import { useEffect, useRef, useState } from "react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { dispatchMapsQuotaExceeded, isMapsQuotaError } from "../utils/coordinates";
function useAutocompleteSuggestions(inputString, enabled, regionBias) {
  const placesLib = useMapsLibrary("places");
  const sessionTokenRef = useRef(null);
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!enabled || !placesLib) return;
    const trimmed = inputString.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      setError(null);
      return;
    }
    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      const request = {
        input: trimmed,
        sessionToken: sessionTokenRef.current ?? void 0,
        includedRegionCodes: ["in"],
        ...regionBias ? {
          locationBias: {
            center: regionBias,
            radius: 25e3
          }
        } : {}
      };
      AutocompleteSuggestion.fetchAutocompleteSuggestions(request).then((res) => {
        if (cancelled) return;
        setSuggestions(res?.suggestions ?? []);
        setIsLoading(false);
      }).catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        setIsLoading(false);
        if (isMapsQuotaError(err)) {
          dispatchMapsQuotaExceeded();
        }
        setError("Unable to fetch place suggestions right now.");
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, placesLib, inputString, regionBias?.lat, regionBias?.lng]);
  return {
    suggestions,
    isLoading,
    error,
    resetSession: () => {
      sessionTokenRef.current = null;
      setSuggestions([]);
    }
  };
}
export {
  useAutocompleteSuggestions
};
