/** The Android app keeps a second copy of what is stored (native.ts): `save` gets every new value, null once cleared. */
export const nativeCopy: { save?: (key: string, json: string | null) => void } = {};
