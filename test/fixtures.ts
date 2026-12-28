import { createConfig } from "../src/config.ts";
import { createMemoryRateLimiter } from "../src/lib/rate-limit.ts";
import { MemoryRepository } from "../src/repositories/memory-repository.ts";
import { GuideService } from "../src/services/guide-service.ts";
import { LibraryService } from "../src/services/library-service.ts";
import type { RawIndexEntry } from "../src/types.ts";

export const SAMPLE_ENTRIES: RawIndexEntry[] = [
  {
    code: "1641945550",
    k: "shots",
    app: "Bevel",
    as: "bevel",
    t: "Bevel Personality Picker Dark Mode Interaction",
    c: "Health & Fitness",
    d: "Swiping horizontally transitions between persona options using carousel paging with spring resistance.",
    tags: ["Carousel", "Picker", "Onboarding", "Swipe"],
    p: "by-app/Bevel/shots/2202-bevel/image-0.png",
    v: "by-app/Bevel/shots/2202-bevel/video.mp4",
    g: "guides/references/1641945550/DESIGN.md",
    w: 2160,
    h: 2160,
    s: 13.72,
    dt: 1797703450713,
  },
  {
    code: "1182766116",
    k: "shots",
    app: "ChatGPT",
    as: "chatgpt",
    t: "ChatGPT New Chat Drag Up Gesture",
    c: "Productivity",
    d: "Pulling up draws a circular progress arc and snaps into a button.",
    tags: ["Drag", "Pull", "Progress", "Spring Physics"],
    p: "by-app/ChatGPT/shots/2200-chatgpt/image-0.png",
    v: "by-app/ChatGPT/shots/2200-chatgpt/video.mp4",
    g: "guides/references/1182766116/DESIGN.md",
    w: 2160,
    h: 2160,
    s: 5.73,
    dt: 1797687444876,
  },
  {
    code: "4425726747",
    k: "motion",
    app: "LG Electronics",
    as: "lg-electronics",
    t: "LG Electronics Motion Identity",
    c: null,
    d: "Circle mark transforms into a playful character with rhythmic scene cuts.",
    tags: ["Motion", "Logo", "Carousel"],
    p: "by-app/LG Electronics/motion/199-lg/image-1.png",
    v: "by-app/LG Electronics/motion/199-lg/video.mp4",
    g: "guides/references/4425726747/DESIGN.md",
    w: 1920,
    h: 1920,
    s: 11.92,
    dt: 1797693789701,
  },
  {
    code: "2774863327",
    k: "apps",
    app: "Bevel",
    as: "bevel",
    t: "Bevel App Guide",
    c: "Health & Fitness",
    d: "Bevel turns daily biometric data into sleep and recovery guidance.",
    tags: ["Onboarding", "Button"],
    p: null,
    v: null,
    g: "guides/apps/bevel-a2a7fc6a/DESIGN.md",
    w: null,
    h: null,
    s: null,
    dt: 1797600000000,
  },
];

export function createTestContext(options: {
  apiLimit?: number;
  mcpLimit?: number;
  guideText?: string;
} = {}) {
  const config = createConfig({
    SITE_URL: "https://design.aarav.wtf",
    API_URL: "https://api.design.aarav.wtf",
    MCP_URL: "https://mcp.design.aarav.wtf",
    REMOVAL_CONTACT: "https://github.com/koryei/Flick/blob/main/REMOVALS.txt",
  });
  const repo = new MemoryRepository(SAMPLE_ENTRIES);
  const library = new LibraryService(repo, config);

  let fetchCalls = 0;
  const cacheMap = new Map<string, Response>();
  const cache = {
    async match(req: Request) {
      const hit = cacheMap.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req: Request, res: Response) {
      cacheMap.set(req.url, res.clone());
    },
  };

  const guides = new GuideService({
    repo,
    config,
    cache,
    fetchFn: async () => {
      fetchCalls += 1;
      return new Response(options.guideText ?? "# Sample Guide\n\nKeep the anchor steady.", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    },
  });

  return {
    config,
    repo,
    library,
    guides,
    getFetchCalls: () => fetchCalls,
    apiLimiter: createMemoryRateLimiter(options.apiLimit ?? 60, 60),
    mcpLimiter: createMemoryRateLimiter(options.mcpLimit ?? 30, 60),
  };
}
