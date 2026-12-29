import { serveImage } from "@/lib/server/images";
import { getEnv } from "@/lib/server/context";

export const GET = async (_req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  return serveImage(getEnv().IMAGES, key);
};
