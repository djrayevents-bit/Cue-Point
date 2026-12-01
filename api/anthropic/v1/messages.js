/**
 * Open Anthropic Messages proxy — DISABLED (security Batch 1).
 *
 * Previously forwarded arbitrary authenticated request bodies to Anthropic,
 * which allowed spend abuse and unconstrained prompts/tools.
 * Use the controlled /api/cue/chat endpoint instead.
 */
const { applyCors } = require("../../_lib/cors");

module.exports = async (req, res) => {
  applyCors(req, res, {
    methods: "POST, OPTIONS",
    headers: "Content-Type, Authorization",
  });
  if (req.method === "OPTIONS") return res.status(200).end();

  return res.status(410).json({
    error: "This Anthropic proxy has been disabled. Use /api/cue/chat instead.",
    code: "ANTHROPIC_PROXY_DISABLED",
  });
};
