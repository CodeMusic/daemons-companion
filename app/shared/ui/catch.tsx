// C-802: one page's crash stays on that page. A tab that throws while it draws used to take the whole app down with it
// -- the game beside it included, which is mounted once and must never be remade (C-187). Now the page shows what went
// wrong and a way back to TODAY; the header, the tabs and the game go on. The error goes to DEVELOPER MODE's LOGS.
// Only drawing is caught here: an error thrown in an unmount cleanup is not (app/AGENTS.md, C-440), so guard those.
import { Component, type ReactNode } from "react";
import { YStack } from "../pad/controls";
import { devLog } from "../../state/dev";
import { Action, Small } from "./ui";

type Props = { children: ReactNode; ink: string; onHome: () => void };
export class PageCatch extends Component<Props, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  componentDidCatch(e: unknown) { devLog("app", `a page stopped: ${e instanceof Error ? e.stack ?? e.message : String(e)}`); }
  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <YStack gap={8}>
        <Small>{`This page stopped: ${this.state.error}`}</Small>{/* DRAFT */}
        <Action label="Back to TODAY" ink={this.props.ink} onPress={() => { this.setState({ error: null }); this.props.onHome(); }} />{/* DRAFT */}
      </YStack>
    );
  }
}
