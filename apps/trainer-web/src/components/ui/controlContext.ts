import { createContext } from "react";

type Control = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};

/** What a control inside a `Field` takes from it. */
export const ControlContext = createContext<Control>({});
