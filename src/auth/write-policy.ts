export function assertWritableRole(role: string | null | undefined) {
  if (!role || role === "jfc_readonly" || role === "hhh" || role === "samadhan" || role === "voicera") throw new Error("This account is read-only.");
}
