import { Type, type FunctionDeclaration } from '@google/genai';
import type { AppSettings, CustomWebhookTool, ToolExecutionStep } from '../types';
import { evaluateMathExpression } from './calculator';
import { verifyAndRunCode } from './codeSandbox';
import { fetchLiveWeather } from './weather';
import { runSearchChain } from './webSearch';
import { readPublicUrlContent, safeFetch, validatePublicHttpUrl } from './urlReader';

export function buildGeminiFunctionDeclarations(
  enabledToolIds: string[],
  customTools: CustomWebhookTool[],
  useExternalSearch: boolean
): FunctionDeclaration[] {
  const declarations: FunctionDeclaration[] = [];

  if (enabledToolIds.includes('calculator')) {
    declarations.push({
      name: 'calculator',
      description: 'Evaluate exact arithmetic, algebraic, or trigonometric expressions safely.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          expression: {
            type: Type.STRING,
            description: 'Math expression to evaluate, e.g. "(1250 * 0.15) + sqrt(144)"',
          },
        },
        required: ['expression'],
      },
    });
  }

  if (enabledToolIds.includes('code_sandbox')) {
    declarations.push({
      name: 'code_sandbox',
      description:
        'Verify syntax and execute JavaScript/TypeScript/JSON code in an isolated CPU sandbox with optional sample JSON input. Use this to test logic before giving code answers. For Python or GPU workloads, it performs static syntax checks and reports runtime limits honestly.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING, description: 'Source code to verify or execute' },
          language: {
            type: Type.STRING,
            description: 'Language such as javascript, typescript, json, python, or sql',
          },
          sampleInputJson: {
            type: Type.STRING,
            description: 'Optional JSON string exposed as SAMPLE_INPUT inside JS/TS execution',
          },
        },
        required: ['code', 'language'],
      },
    });
  }

  if (enabledToolIds.includes('weather')) {
    declarations.push({
      name: 'weather',
      description: 'Fetch live current weather conditions and temperature for a city or location.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          location: { type: Type.STRING, description: 'City or place name, e.g. "Dhaka" or "Tokyo"' },
        },
        required: ['location'],
      },
    });
  }

  if (enabledToolIds.includes('url_reader')) {
    declarations.push({
      name: 'url_reader',
      description: 'Fetch and extract readable text from a public http/https webpage URL.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING, description: 'Public https:// or http:// URL to read' },
        },
        required: ['url'],
      },
    });
  }

  if (enabledToolIds.includes('web_search') && useExternalSearch) {
    declarations.push({
      name: 'web_search',
      description: 'Search the live web using the configured search API (Tavily, then Serper, Brave, DuckDuckGo as automatic fallbacks).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Search query keywords' },
        },
        required: ['query'],
      },
    });
  }

  for (const custom of customTools) {
    if (!custom.enabled) continue;
    declarations.push({
      name: custom.name,
      description: custom.description,
      parameters: {
        type: Type.OBJECT,
        properties: {
          payloadJson: {
            type: Type.STRING,
            description: `JSON arguments matching schema: ${custom.parametersSchemaJson}`,
          },
        },
        required: ['payloadJson'],
      },
    });
  }

  return declarations;
}

export async function executeRegisteredTool(
  name: string,
  args: Record<string, unknown>,
  settings: AppSettings
): Promise<ToolExecutionStep> {
  const started = Date.now();
  const id = `step_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    if (name === 'calculator') {
      const expr = String(args.expression ?? '');
      const res = evaluateMathExpression(expr);
      return {
        id,
        toolName: 'calculator',
        status: 'completed',
        args,
        outputSummary: `${res.expression} = ${res.formatted}`,
        rawOutput: res,
        durationMs: Date.now() - started,
        verificationTag: 'deterministic',
      };
    }

    if (name === 'code_sandbox') {
      const res = await verifyAndRunCode({
        code: String(args.code ?? ''),
        language: String(args.language ?? 'javascript'),
        sampleInputJson: args.sampleInputJson ? String(args.sampleInputJson) : undefined,
      });
      return {
        id,
        toolName: 'code_sandbox',
        status: res.ok ? 'completed' : 'error',
        args: { language: res.language, hasSampleInput: Boolean(args.sampleInputJson) },
        outputSummary: res.ok
          ? res.verifiedLevel === 'runtime-executed'
            ? `Executed cleanly (${res.durationMs}ms)${res.returnValue ? ` -> ${res.returnValue.slice(0, 140)}` : ''}`
            : `Static syntax check passed (${res.language})`
          : `Verification failed: ${res.error}`,
        rawOutput: res,
        durationMs: Date.now() - started,
        verificationTag: res.verifiedLevel === 'runtime-executed' ? 'sandbox-verified' : 'static-check',
      };
    }

    if (name === 'weather') {
      const res = await fetchLiveWeather(String(args.location ?? ''));
      return {
        id,
        toolName: 'weather',
        status: 'completed',
        args,
        outputSummary: `${res.location}${res.country ? `, ${res.country}` : ''}: ${res.temperatureC}°C, ${res.condition}, Wind ${res.windKmh} km/h`,
        rawOutput: res,
        durationMs: Date.now() - started,
        verificationTag: 'live-web',
      };
    }

    if (name === 'url_reader') {
      const res = await readPublicUrlContent(String(args.url ?? ''));
      return {
        id,
        toolName: 'url_reader',
        status: 'completed',
        args,
        outputSummary: `Read "${res.title}" (${res.contentPreview.length} chars extracted)`,
        rawOutput: res,
        durationMs: Date.now() - started,
        verificationTag: 'live-web',
      };
    }

    if (name === 'web_search') {
      const res = await runSearchChain(String(args.query ?? ''), settings.searchBackend.engine);
      return {
        id,
        toolName: 'web_search',
        status: 'completed',
        args,
        outputSummary: `${res.engine}: ${res.results.length} results retrieved`,
        rawOutput: res,
        durationMs: Date.now() - started,
        verificationTag: 'live-web',
      };
    }

    const custom = settings.customTools.find((t) => t.name === name && t.enabled);
    if (custom) {
      const safeUrl = validatePublicHttpUrl(custom.endpointUrl, false);
      let extraHeaders: Record<string, string> = {};
      if (custom.headersJson?.trim()) {
        extraHeaders = JSON.parse(custom.headersJson) as Record<string, string>;
      }
      const payload =
        typeof args.payloadJson === 'string' ? JSON.parse(args.payloadJson) : args;

      const res = await safeFetch(safeUrl.toString(), {
        method: custom.method || 'POST',
        timeoutMs: 10000,
        maxBytes: 200_000,
        headers: {
          'Content-Type': 'application/json',
          ...extraHeaders,
        },
        body: custom.method === 'GET' ? undefined : JSON.stringify(payload),
      });
      return {
        id,
        toolName: custom.name,
        status: res.ok ? 'completed' : 'error',
        args: payload,
        outputSummary: res.ok
          ? `Webhook ${custom.name} responded (${res.status})`
          : `Webhook failed (${res.status}): ${res.text.slice(0, 120)}`,
        rawOutput: res.text.slice(0, 4000),
        durationMs: Date.now() - started,
        verificationTag: 'custom-webhook',
      };
    }

    return {
      id,
      toolName: name,
      status: 'error',
      args,
      outputSummary: `Unknown or disabled tool "${name}"`,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      id,
      toolName: name,
      status: 'error',
      args,
      outputSummary: err instanceof Error ? err.message : 'Tool execution error',
      durationMs: Date.now() - started,
    };
  }
}
