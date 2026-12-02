import type { Content, Part } from '@google/genai';
import type {
  AppSettings,
  ArtifactItem,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  GroundingSource,
  ProjectWorkspace,
  ThinkingTier,
  ToolExecutionStep,
  WorkspaceMode,
} from '../types';
import { formatGeminiError, getGeminiClient, mapThinkingLevel } from '../providers/geminiClient';
import { isQuotaError as isGeminiQuota, withBusyRetry } from '../providers/retry';
import { callOpenAICompatible, generateOpenAIImage, type OpenAIMessage } from '../providers/openaiCompatible';
import { callAnthropicCompatible } from '../providers/anthropicCompatible';
import { buildSystemInstruction, resolveActiveProvider } from '../providers/router';
import { buildGeminiFunctionDeclarations, executeRegisteredTool } from '../tools/registry';

function extractArtifactsFromText(
  text: string,
  chatId: string,
  messageId: string
): ArtifactItem[] {
  const artifacts: ArtifactItem[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let idx = 1;
  const now = new Date().toISOString();

  while ((match = regex.exec(text)) !== null) {
    const lang = (match[1] || 'text').toLowerCase();
    const code = match[2].trim();
    if (code.length < 40) continue;

    const firstLine = code.split('\n')[0] || '';
    const titleHint = firstLine.match(/(?:artifact|file):\s*(.+)/i)?.[1]?.trim();

    let kind: ArtifactItem['kind'] = 'code';
    if (lang === 'html') kind = 'html';
    else if (lang === 'svg') kind = 'svg';
    else if (lang === 'json') kind = 'json';
    else if (lang === 'markdown' || lang === 'md') kind = 'markdown';

    artifacts.push({
      id: `art_${Date.now()}_${idx++}_${Math.random().toString(36).slice(2, 6)}`,
      chatId,
      messageId,
      title: titleHint || `snippet-${idx - 1}.${lang || 'txt'}`,
      kind,
      language: lang,
      content: code,
      createdAt: now,
      updatedAt: now,
    });
  }

  return artifacts;
}

function buildUserParts(prompt: string, attachments: ChatAttachment[] = []): Part[] {
  const parts: Part[] = [];

  for (const att of attachments) {
    if (att.dataBase64 && att.mimeType.startsWith('image/')) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.dataBase64,
        },
      });
    } else if (att.textPreview) {
      parts.push({
        text: `[Attached File: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textPreview.slice(0, 16000)}\n\`\`\``,
      });
    }
  }

  parts.push({ text: prompt });
  return parts;
}

/**
 * Conversation context sent to the model on every turn: the newest messages that fit a size budget
 * (up to 60 messages / ~120k characters), oldest-first. Failed turns (empty content) are skipped.
 * The full conversation always stays stored in the database; this only limits what one request carries.
 */
export function recentHistory(messages: ChatMessage[], maxMessages = 60, maxChars = 120_000): ChatMessage[] {
  const picked: ChatMessage[] = [];
  let chars = 0;
  for (let i = messages.length - 1; i >= 0 && picked.length < maxMessages; i--) {
    const m = messages[i];
    if (!m.content || !m.content.trim()) continue;
    if (chars + m.content.length > maxChars && picked.length > 0) break;
    chars += m.content.length;
    picked.push(m);
  }
  return picked.reverse();
}

export async function runChatTurn(params: {
  session: ChatSession;
  settings: AppSettings;
  project?: ProjectWorkspace;
  prompt: string;
  attachments?: ChatAttachment[];
  providerId?: string;
  modelId?: string;
  mode?: WorkspaceMode;
  thinkingTier?: ThinkingTier;
  enabledTools?: string[];
}): Promise<{
  assistantMessage: ChatMessage;
  createdArtifacts: ArtifactItem[];
  updatedInteractionId?: string;
}> {
  const mode = params.mode || params.session.mode || 'chat';
  const thinkingTier = params.thinkingTier || params.session.thinkingTier || 'high';
  const enabledTools = params.enabledTools ?? params.session.enabledTools ?? params.settings.enabledBuiltinTools;
  const { provider, modelId } = resolveActiveProvider(
    params.settings,
    params.providerId || params.session.providerId,
    params.modelId || params.session.modelId
  );

  const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const systemInstruction = buildSystemInstruction({
    settings: params.settings,
    mode,
    thinkingTier,
    projectInstructions: params.project?.systemInstructions,
    projectKnowledge: params.project?.knowledgeNotes,
  });

  // 1. IMAGE GENERATION MODE
  if (mode === 'image' || modelId.includes('image') || modelId === 'dall-e-3') {
    if (provider.kind === 'openai-compatible') {
      const img = await generateOpenAIImage({
        provider,
        model: modelId.includes('dall-e') ? modelId : 'dall-e-3',
        prompt: params.prompt,
      });
      return {
        assistantMessage: {
          id: msgId,
          role: 'assistant',
          providerId: provider.id,
          modelId,
          mode,
          thinkingTier,
          content: img.revisedPrompt ? `Generated image: ${img.revisedPrompt}` : 'Generated image below.',
          mediaOutputs: [{ type: 'image', dataUrl: img.dataUrl, mimeType: 'image/png', caption: params.prompt }],
          createdAt: now,
        },
        createdArtifacts: [],
      };
    }

    const ai = getGeminiClient();
    const imageModel = modelId.includes('image') ? modelId : 'gemini-3.1-flash-lite-image';
    try {
      const response = await ai.models.generateContent({
        model: imageModel,
        contents: { parts: buildUserParts(params.prompt, params.attachments) },
        config: {
          imageConfig: { aspectRatio: '16:9' },
        },
      });

      const mediaOutputs: ChatMessage['mediaOutputs'] = [];
      let textOut = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          mediaOutputs.push({
            type: 'image',
            dataUrl: `data:${mime};base64,${part.inlineData.data}`,
            mimeType: mime,
            caption: params.prompt,
          });
        } else if (part.text) {
          textOut += part.text;
        }
      }

      return {
        assistantMessage: {
          id: msgId,
          role: 'assistant',
          providerId: provider.id,
          modelId: imageModel,
          mode: 'image',
          thinkingTier,
          content: textOut || (mediaOutputs.length ? 'Image generated successfully.' : 'No image returned by model.'),
          mediaOutputs,
          createdAt: now,
        },
        createdArtifacts: [],
      };
    } catch (err) {
      throw new Error(formatGeminiError(err, imageModel));
    }
  }

  // 2. VIDEO GENERATION MODE (Gemini Omni Flash via Interactions API)
  if (mode === 'video' || modelId === 'gemini-omni-1.2-flash') {
    const ai = getGeminiClient();
    const videoModel = 'gemini-omni-1.2-flash';
    try {
      const interaction = await ai.interactions.create(
        {
          model: videoModel,
          input: params.prompt,
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: '16:9',
            duration: '6s',
            resolution: '720p',
          },
        },
        { timeout: 300000 }
      );

      const mediaOutputs: ChatMessage['mediaOutputs'] = [];
      const videoPart = interaction.output_video;
      if (videoPart?.data) {
        const mime = videoPart.mime_type || 'video/mp4';
        mediaOutputs.push({
          type: 'video',
          dataUrl: `data:${mime};base64,${videoPart.data}`,
          mimeType: mime,
          caption: params.prompt,
        });
      }

      return {
        assistantMessage: {
          id: msgId,
          role: 'assistant',
          providerId: 'gemini',
          modelId: videoModel,
          mode: 'video',
          thinkingTier,
          content:
            mediaOutputs.length > 0
              ? 'Video clip generated via Gemini Omni Flash.'
              : interaction.output_text || 'Video interaction completed without video bytes.',
          mediaOutputs,
          createdAt: now,
        },
        createdArtifacts: [],
        updatedInteractionId: interaction.id,
      };
    } catch (err) {
      throw new Error(formatGeminiError(err, videoModel));
    }
  }

  // 3. ANTHROPIC COMPATIBLE TEXT PROVIDER
  if (provider.kind === 'anthropic') {
    const history = recentHistory(params.session.messages).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    history.push({ role: 'user', content: params.prompt });

    const out = await callAnthropicCompatible({
      provider,
      model: modelId,
      systemPrompt: systemInstruction,
      messages: history,
    });

    const createdArtifacts = extractArtifactsFromText(out.content, params.session.id, msgId);
    return {
      assistantMessage: {
        id: msgId,
        role: 'assistant',
        providerId: provider.id,
        modelId,
        mode,
        thinkingTier,
        content: out.content,
        artifactIds: createdArtifacts.map((a) => a.id),
        createdAt: now,
      },
      createdArtifacts,
    };
  }

  // 4. OPENAI-COMPATIBLE / SELF-HOSTED CLOUD PROVIDER (WITH TOOL CALLING LOOP)
  if (provider.kind === 'openai-compatible') {
    const oaiMessages: OpenAIMessage[] = [{ role: 'system', content: systemInstruction }];
    for (const m of recentHistory(params.session.messages)) {
      oaiMessages.push({ role: m.role, content: m.content });
    }
    oaiMessages.push({ role: 'user', content: params.prompt });

    const declarations = buildGeminiFunctionDeclarations(
      enabledTools,
      params.settings.customTools,
      enabledTools.includes('web_search')
    );
    const oaiTools = declarations.map((d) => ({
      type: 'function' as const,
      function: {
        name: d.name || 'tool',
        description: d.description || '',
        parameters: (d.parameters as unknown as Record<string, unknown>) || { type: 'object', properties: {} },
      },
    }));

    const toolSteps: ToolExecutionStep[] = [];
    let finalContent = '';

    for (let turn = 0; turn < 4; turn++) {
      const res = await callOpenAICompatible({
        provider,
        model: modelId,
        messages: oaiMessages,
        tools: oaiTools.length > 0 ? oaiTools : undefined,
      });

      if (!res.toolCalls || res.toolCalls.length === 0) {
        finalContent = res.content;
        break;
      }

      oaiMessages.push({
        role: 'assistant',
        content: res.content || null,
        tool_calls: res.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      });

      for (const tc of res.toolCalls) {
        const step = await executeRegisteredTool(tc.name, tc.args, params.settings);
        toolSteps.push(step);
        oaiMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(step.rawOutput ?? { summary: step.outputSummary }),
        });
      }
    }

    const createdArtifacts = extractArtifactsFromText(finalContent, params.session.id, msgId);
    return {
      assistantMessage: {
        id: msgId,
        role: 'assistant',
        providerId: provider.id,
        modelId,
        mode,
        thinkingTier,
        content: finalContent || 'Completed tool execution.',
        toolSteps: toolSteps.length ? toolSteps : undefined,
        artifactIds: createdArtifacts.map((a) => a.id),
        createdAt: now,
      },
      createdArtifacts,
    };
  }

  // 5. PRIMARY GEMINI ENGINE (THINKING + HYBRID SEARCH GROUNDING + FUNCTION CALLING)
  const ai = getGeminiClient();
  const useGoogleGrounding =
    enabledTools.includes('web_search') &&
    params.settings.searchBackend.engine === 'gemini-grounding';

  const functionDeclarations = buildGeminiFunctionDeclarations(
    enabledTools,
    params.settings.customTools,
    !useGoogleGrounding
  );

  const tools: Array<Record<string, unknown>> = [];
  if (useGoogleGrounding) {
    tools.push({ googleSearch: {} });
  }
  if (functionDeclarations.length > 0) {
    tools.push({ functionDeclarations });
  }

  const contents: Content[] = [];
  for (const m of recentHistory(params.session.messages)) {
    contents.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    });
  }
  contents.push({
    role: 'user',
    parts: buildUserParts(params.prompt, params.attachments),
  });

  const thinkingLevel = mapThinkingLevel(modelId, thinkingTier);
  const config: Record<string, unknown> = {
    systemInstruction,
  };

  if (thinkingLevel) {
    config.thinkingConfig = {
      thinkingLevel,
      includeThoughts: true,
    };
  }

  if (tools.length > 0) {
    config.tools = tools;
    if (useGoogleGrounding && functionDeclarations.length > 0) {
      config.toolConfig = { includeServerSideToolInvocations: true };
    }
  }

  const toolSteps: ToolExecutionStep[] = [];
  const groundingSources: GroundingSource[] = [];
  let thinkingSummary = '';
  let finalText = '';
  let groundingFailedOver = false;

  try {
    for (let stepIdx = 0; stepIdx < 5; stepIdx++) {
      let response;
      try {
        response = await withBusyRetry(() => ai.models.generateContent({ model: modelId, contents, config }));
      } catch (callErr) {
        // Gemini's own Google Search quota is used up -> continue with the external search chain (Tavily/Serper/...)
        if (useGoogleGrounding && !groundingFailedOver && isGeminiQuota(callErr)) {
          groundingFailedOver = true;
          const decls = buildGeminiFunctionDeclarations(enabledTools, params.settings.customTools, true);
          config.tools = decls.length > 0 ? [{ functionDeclarations: decls }] : undefined;
          delete config.toolConfig;
          toolSteps.push({ id: `fb_${Date.now()}`, toolName: 'search_failover', status: 'completed', args: {}, outputSummary: 'Gemini search quota reached; switched to Tavily/Serper search.', durationMs: 0 });
          stepIdx--;
          continue;
        }
        throw callErr;
      }

      const candidateContent = response.candidates?.[0]?.content;
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const ch of chunks) {
          if (ch.web?.uri) {
            if (!groundingSources.some((s) => s.uri === ch.web!.uri)) {
              groundingSources.push({
                title: ch.web.title || ch.web.uri,
                uri: ch.web.uri,
              });
            }
          }
        }
      }

      if (candidateContent?.parts) {
        for (const part of candidateContent.parts) {
          if ((part as { thought?: boolean }).thought && part.text) {
            thinkingSummary += (thinkingSummary ? '\n' : '') + part.text;
          }
        }
      }

      const fnCalls = response.functionCalls;
      if (!fnCalls || fnCalls.length === 0) {
        finalText = response.text || '';
        break;
      }

      if (candidateContent) {
        contents.push(candidateContent);
      }

      const fnResponseParts: Part[] = [];
      for (const call of fnCalls) {
        const callName = call.name || 'unknown_tool';
        const callArgs = (call.args || {}) as Record<string, unknown>;
        const step = await executeRegisteredTool(callName, callArgs, params.settings);
        toolSteps.push(step);
        fnResponseParts.push({
          functionResponse: {
            id: call.id,
            name: callName,
            response: {
              ok: step.status === 'completed',
              summary: step.outputSummary,
              data: step.rawOutput ?? step.outputSummary,
            },
          },
        });
      }

      contents.push({
        role: 'user',
        parts: fnResponseParts,
      });
    }

    const createdArtifacts = extractArtifactsFromText(finalText, params.session.id, msgId);
    // Mark code artifacts as verified if code_sandbox succeeded during this turn
    const sandboxPassed = toolSteps.some(
      (s) => s.toolName === 'code_sandbox' && s.status === 'completed'
    );
    for (const art of createdArtifacts) {
      if (art.kind === 'code' && sandboxPassed) {
        art.verified = true;
        art.verificationNote = 'Verified via code_sandbox in this turn';
      }
    }

    return {
      assistantMessage: {
        id: msgId,
        role: 'assistant',
        providerId: provider.id,
        modelId,
        mode,
        thinkingTier,
        thinkingSummary: thinkingSummary.trim() || undefined,
        toolSteps: toolSteps.length > 0 ? toolSteps : undefined,
        groundingSources: groundingSources.length > 0 ? groundingSources : undefined,
        artifactIds: createdArtifacts.map((a) => a.id),
        content: finalText || 'Completed agent execution.',
        createdAt: now,
      },
      createdArtifacts,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err, modelId));
  }
}
