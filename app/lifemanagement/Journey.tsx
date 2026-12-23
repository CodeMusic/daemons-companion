// C-298 (the user, 2026-11-05: "Currently goals is a top most tab. We should make something more general and within that
// tab there would be the section for goals as well as some new sections"): JOURNEY, where GOALS was -- its sections in a
// row, GOALS first (the one goal, its steps, WALKING) and the JOURNAL. A new section is one more pair in SECTIONS.
import { useState } from "react";
import { YStack } from "../shared/pad/controls";
import { Segments } from "../shared/ui/ui";
import { GoalsScreen } from "./Goals";
import { JournalSection } from "./Journal";
import { AreteSection } from "./Arete";   // C-433
import { RecipesSection } from "./Recipes";   // C-433
import { LearningSection } from "./Learning";   // C-433
import { MineSection } from "./Mine";   // C-433
import { ResearchSection } from "./Research";   // C-454
import { NotesSection } from "./Notes";   // C-631
import { ProgressionSection } from "./Progression";   // C-622

const SECTIONS = [["goals", "GOALS"], ["progression", "PROGRESS"], ["journal", "JOURNAL"], ["notes", "NOTES"], ["research", "RESEARCH"], ["recipes", "RECIPES"], ["learning", "LEARNING"], ["mine", "MINE"], ["arete", "ARETE"]] as const;   // DRAFT (C-433: RECIPES; ARETE and THE REWARD SHELF; C-454: RESEARCH, beside the JOURNAL; C-622: PROGRESSION, by GOALS; C-631: NOTES)
type Section = (typeof SECTIONS)[number][0];
let kept: Section = "goals";                                             // the section you left, while the app is open

export function JourneyScreen({ reload, ink }: { reload: () => void; ink: string }) {
  const [section, setSection] = useState<Section>(kept);
  const pick = (s: Section) => { kept = s; setSection(s); };
  return (
    <YStack gap={14}>
      <Segments value={section} onChange={pick} options={SECTIONS.map(([v, l]) => [v, l] as [Section, string])} />
      {section === "goals" ? <GoalsScreen reload={reload} ink={ink} /> : section === "journal" ? <JournalSection ink={ink} />
        : section === "progression" ? <ProgressionSection ink={ink} /> : section === "notes" ? <NotesSection ink={ink} />
        : section === "research" ? <ResearchSection ink={ink} />
        : section === "recipes" ? <RecipesSection ink={ink} /> : section === "learning" ? <LearningSection ink={ink} />
        : section === "mine" ? <MineSection ink={ink} /> : <AreteSection ink={ink} />}
    </YStack>
  );
}
