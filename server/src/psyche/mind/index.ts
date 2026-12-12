// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: ONE MIND's core, its public face. MIND: nothing here imports the machine or calls a model.
export * from "./types.js";
