export function isReadyToPackage(status: string) {
  return status === "READY_TO_PACKAGE" || status === "PACKAGED";
}
