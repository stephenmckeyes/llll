"use client";

import { createContext, useContext } from "react";

import type { FormPart } from "@/lib/domain/form-parts";

const FormPartsContext = createContext<readonly FormPart[]>([]);

/** Says which extra parts this person wants on every add and edit form below it. */
export function FormPartsProvider({
  parts,
  children,
}: {
  parts: readonly FormPart[];
  children: React.ReactNode;
}) {
  return <FormPartsContext.Provider value={parts}>{children}</FormPartsContext.Provider>;
}

export const useFormParts = () => useContext(FormPartsContext);
