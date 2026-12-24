import { feed } from "@/services/sports-intel-feed";

export async function GET(request: Request) {
  return feed(request);
}
