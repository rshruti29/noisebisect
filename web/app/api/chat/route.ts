import { answer } from "../../../lib/chat";
import reviews from "../../../public/demo/prs.json";

export function POST(req: Request): Promise<Response> {
  return answer(req, reviews, process.env.GROQ_API_KEY);
}
