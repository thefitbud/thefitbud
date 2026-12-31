/** `**Name**` in the handbook's text is a name that is on the screen. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, index) => (index % 2 ? <b key={index}>{part}</b> : part))}
    </>
  );
}
