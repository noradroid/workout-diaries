/** "supabase" for the Vercel deployment, "artifact" for the Claude artifact preview (VITE_BACKEND=artifact). */
export const BACKEND: "supabase" | "artifact" = import.meta.env.VITE_BACKEND === "artifact" ? "artifact" : "supabase";

/** True in the Android app (`vite build --mode android`). */
export const NATIVE = import.meta.env.MODE === "android";
