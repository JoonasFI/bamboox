// Pieces shared by the tools' parameter panels.

/** A remark shown under a control: a problem to fix, or a helpful suggestion. */
export interface FieldMessage {
  text: string;
  tone: 'warning' | 'hint';
  /** Optional one-click fix or shortcut. */
  action?: { label: string; run: () => void };
}

export interface Panel {
  /** Re-reads the parameters after they were changed from outside the panel. */
  refresh(): void;
  /** Empty element right below the material control, for the colour swatches. */
  colorHost: HTMLElement;
  /** Shows these remarks under their controls and clears all others. */
  setMessages(messages: Readonly<Record<string, FieldMessage | undefined>>): void;
  /** Sets the small summary line at the bottom of a section; an empty text hides it. */
  setSectionNote(sectionId: string, text: string): void;
}
