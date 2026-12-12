"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Lightbulb } from "lucide-react";

interface GuideModeContextValue {
  readonly guideEnabled: boolean;
  readonly toggleGuide: () => void;
}

const GuideModeContext = createContext<GuideModeContextValue>({
  guideEnabled: false,
  toggleGuide: () => undefined,
});

export interface GuideModeProviderProps {
  readonly children: ReactNode;
}

export function GuideModeProvider({
  children,
}: GuideModeProviderProps): ReactElement {
  const [guideEnabled, setGuideEnabled] = useState<boolean>(false);

  function toggleGuide(): void {
    setGuideEnabled((prev) => !prev);
  }

  return (
    <GuideModeContext.Provider value={{ guideEnabled, toggleGuide }}>
      {children}
    </GuideModeContext.Provider>
  );
}

export function useGuideMode(): GuideModeContextValue {
  return useContext(GuideModeContext);
}

export interface GuideHintProps {
  readonly text: string;
}

export function GuideHint({ text }: GuideHintProps): ReactElement | null {
  const { guideEnabled } = useGuideMode();

  if (!guideEnabled) {
    return null;
  }

  return (
    <div
      role="note"
      className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700"
    >
      <Lightbulb className="text-primary size-3.5 shrink-0" />
      <span>{text}</span>
    </div>
  );
}
