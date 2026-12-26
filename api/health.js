import { health } from "../lib/handler.js";
export default function handler(req, res) {
  const out = health();
  res.status(out.status).json(out.json);
}
