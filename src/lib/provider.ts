export function resolveKey(request: Request, provider: "gemini" | "sandcovery" | "wellknown"): string {
  const envKey = provider === "gemini" ? process.env.GEMINI_API_KEY : provider === "sandcovery" ? process.env.SANDCOVERY_API_KEY : process.env.WELLKNOWN_API_KEY;
  return envKey || request.headers.get(`x-session-${provider}-key`) || "";
}
