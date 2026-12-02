# Personal AI — Prompt Box & Agentic Studio

একটি সাধারণ পাবলিক ওয়েবসাইট: যে কেউ অ্যাকাউন্ট খুলে ব্যবহার করতে পারে, **প্রত্যেকের চ্যাট/প্রজেক্ট/সেটিংস আলাদা** থাকে।
React 19 + Vite + TypeScript + Tailwind 4 · Node/Express API · Gemini API · Supabase (Auth + Database)।

## বিস্তারিত গাইড
ডাটাবেজ, টুল, সেটিংস, সার্চ ও এডিটের পূর্ণ ব্যাখ্যা `GUIDE.md`-তে।

## ডিজাইন
Claude অ্যাপের মতো পরিষ্কার ও হালকা ইন্টারফেস। রঙ, ফন্ট ও সাইজের নিয়ম `DESIGN.md`-তে, বদলাতে হয় `src/index.css`-এ।

## কীভাবে কাজ করে
- **লগইন:** Supabase Auth (ইমেইল+পাসওয়ার্ড ও Google)।
- **ডেটা:** সব Supabase-এ। ব্রাউজারের লগইন টোকেন Supabase-এ পাঠানো হয়, আর ডাটাবেজের **Row Level Security** নিজেই অন্যের রো আটকায়।
  (সার্ভারে `service_role` key লাগে না।)
- **কনটেক্সট:** প্রতিটি চ্যাটের সম্পূর্ণ কথোপকথন ডাটাবেজে থাকে। প্রতি অনুরোধে সাম্প্রতিক ~৬০ মেসেজ (~১২০k অক্ষর) মডেলকে যায়।
- **ত্রুটি:** মডেল উত্তর না দিলে কিছুই সেভ হয় না। স্ক্রিনে Retry / Edit বাটন আসে, রিফ্রেশ করলে ত্রুটির লেখা থাকে না।
- **চ্যাট:** প্রথম উত্তরের পর নিজে থেকে শিরোনাম হয়; Rename, Pin, Delete (ডিলিট করলে ক্লাউড থেকেও মোছে)।
- **সীমা:** ইউজারপ্রতি দিনে ৫০টি **সফল** উত্তর (আপনার Gemini key বাঁচাতে)। ব্যর্থ চেষ্টা গোনা হয় না। বদলাতে `supabase/schema.sql`-এ `personal_ai_quota_limit()`-এর `50` পাল্টে আবার Run করুন।
- **নিরাপত্তা:** Code Sandbox আলাদা লক-করা প্রসেসে, SSRF সুরক্ষা, ইউজার সার্ভারের env/secret পড়তে পারে না, রেট-লিমিট।

## ১) Supabase সেটআপ
1. https://supabase.com → New project।
2. **SQL Editor → New query** → `supabase/schema.sql` পুরোটা পেস্ট → **Run**। (আগের `closeai_*` টেবিল থাকলে ফাইল নিজেই `personal_ai_*` নামে বদলে ডেটা রেখে দেয়।) (টেবিল, RLS, দৈনিক সীমা তৈরি হবে।)
3. **Project Settings → API:** `Project URL` ও `anon public` key কপি করুন।
4. **Authentication → Providers → Email:** চালু রাখুন, **Confirm email** চালু।
5. **Google:** Google Cloud Console → Credentials → OAuth client (Web)। Authorized redirect URI: `https://<প্রজেক্ট>.supabase.co/auth/v1/callback`।
   Client ID/Secret → Supabase → Authentication → Providers → Google → Enable।
6. **Authentication → URL Configuration:** Vercel ঠিকানা পাওয়ার পর
   *Site URL* = `https://আপনার-অ্যাপ.vercel.app`, *Redirect URLs*-এ যোগ: `https://আপনার-অ্যাপ.vercel.app/**`
7. (প্রস্তাবিত) Authentication → Attack Protection → CAPTCHA চালু করুন, ফেক অ্যাকাউন্ট ঠেকাতে।

## ২) GitHub
রিপো নাম `personal_ai`। পুশের আগে `git status` দেখুন, `.env` তালিকায় থাকলে থামুন (`.gitignore`-এ আছে)।

## ৩) Vercel (Environment Variables-এর নাম)
| নাম | মান | বাধ্যতামূলক |
|---|---|---|
| `GEMINI_API_KEY` | আপনার Gemini key | হ্যাঁ |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | হ্যাঁ |
| `SUPABASE_ANON_KEY` | anon public key | হ্যাঁ |
| `ALLOWED_EMAILS` | খালি = সবাই সাইন-আপ করতে পারবে; ইমেইল দিলে শুধু ওরা | না |

Import করে Deploy। `vercel.json` সব বলে দিয়েছে (Build: `npm run build:vercel`)। ফ্রেমওয়ার্ক প্রিসেট **Other** থাকবে।
> ফাংশনের সর্বোচ্চ সময় ৬০ সেকেন্ড। অনেক লম্বা Max-thinking বা ভিডিও জেনারেশন এর চেয়ে বেশি লাগলে টাইমআউট হবে।
> Vercel-এ প্রতিটি রেসপন্স ~৪.৫MB-এর মধ্যে থাকতে হয়, তাই বড় ছবি/ভিডিও সেভ হবে না (অ্যাপ জানিয়ে দেয়)।

## ৪) লোকালি দেখতে (ঐচ্ছিক)
```
npm install
cp .env.example .env     # মান বসান
npm run dev              # http://127.0.0.1:3000
```
Supabase লাইন ফাঁকা রাখলে লগইন ছাড়া লোকাল মোড (ডেটা `.data/` ফাইলে)।

## কোথায় কী এডিট করবেন
| কাজ | ফাইল |
|---|---|
| API রুট, কোটা, সীমা | `server/app.ts` |
| লগইন নিয়ম | `server/auth.ts` |
| ডাটাবেজ স্টোরেজ | `server/storage/SupabaseUserStorage.ts`, `supabase/schema.sql` |
| নতুন টুল | `server/tools/registry.ts`, `src/constants/catalog.ts` |
| কনটেক্সট সাইজ | `server/agent/runner.ts` (`recentHistory`) |
| UI | `src/components/` |
| Vercel বিল্ড | `scripts/build-vercel.mjs`, `vercel.json` |

`npm test` চালিয়ে লগইন, ডেটা-আলাদা-থাকা, sandbox, SSRF পরীক্ষা করা যায়।
