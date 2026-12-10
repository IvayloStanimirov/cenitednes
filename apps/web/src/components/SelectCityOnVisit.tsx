"use client";

import { useEffect } from "react";
import { useCity } from "./city";

/** A city page makes its city the selected one, so the header and the next pages match it. */
export function SelectCityOnVisit({ cityKey }: { cityKey: string }) {
  const { setCity } = useCity();
  useEffect(() => {
    setCity(cityKey);
  }, [cityKey, setCity]);
  return null;
}
