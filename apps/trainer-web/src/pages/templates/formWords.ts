/** Answer types in plain words, for a form that is being read. */
const WORDS: Record<string, string> = {
  text: "Short answer",
  short_text: "Short answer",
  textarea: "Long answer",
  long_text: "Long answer",
  select: "Pick one",
  single_choice: "Pick one",
  multiple_choice: "Pick any",
  number: "Number",
  yes_no: "Yes or no",
  measurement: "Measurement",
  scale_1_5: "Scale of 1 to 5",
  photo_intent: "Photo",
};

export const answerWords = (type: string): string => WORDS[type] ?? "Answer";
