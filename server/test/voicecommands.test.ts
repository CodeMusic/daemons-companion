// C-739: TALK's first words -- paint or draw, sing about, sing along or sing your song (about ...), open, dream -- and
// anything else a conversation
import { describe, expect, it } from "vitest";
import { command } from "../src/shared/voicecommands.js";

const PLACES = [
  { id: "site:hoard", names: ["hoard", "the hoard"] },
  { id: "site:engine", names: ["engine room", "the engine room", "engine"] },
  { id: "tab:journey", names: ["journey"] },
  { id: "tab:aether", names: ["aether", "the aether"] },
];
const c = (s: string) => command(s, PLACES);

describe("C-739: TALK's trigger words", () => {
  it("paints or draws what follows", () => {
    expect(c("Paint a fox in snow.")).toEqual({ kind: "paint", rest: "a fox in snow" });
    expect(c("draw, a tree")).toEqual({ kind: "paint", rest: "a tree" });
  });
  it("sings ABOUT something -- 'sing' alone is talk", () => {
    expect(c("Sing about rain")).toEqual({ kind: "sing", rest: "rain" });
    expect(c("sing the blues")).toMatchObject({ kind: "talk" });
  });
  it("sings its own song, and its own song with new words", () => {
    expect(c("sing along")).toMatchObject({ kind: "singOwn" });
    expect(c("Sing your song")).toMatchObject({ kind: "singOwn" });
    expect(c("sing your song about the sea")).toEqual({ kind: "singOwnAbout", rest: "the sea" });
  });
  it("opens a site or a tab by its name", () => {
    expect(c("open the hoard")).toEqual({ kind: "open", rest: "the hoard", place: "site:hoard" });
    expect(c("Open the engine room please")).toMatchObject({ kind: "open", place: "site:engine" });
    expect(c("open journey")).toMatchObject({ kind: "open", place: "tab:journey" });
    expect(c("open nowhere")).toMatchObject({ kind: "talk" });
  });
  it("dreams what follows", () => {
    expect(c("dream of a slow river")).toEqual({ kind: "dream", rest: "a slow river" });
    expect(c("Dream a field of bells")).toEqual({ kind: "dream", rest: "a field of bells" });
  });
  it("a trigger word with nothing after it, or not first, is talk", () => {
    expect(c("paint")).toMatchObject({ kind: "talk", rest: "paint" });
    expect(c("I want to paint")).toMatchObject({ kind: "talk" });
    expect(c("sing about")).toMatchObject({ kind: "talk" });
    expect(c("")).toMatchObject({ kind: "talk", rest: "" });
  });
});
