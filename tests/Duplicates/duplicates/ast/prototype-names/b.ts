function readValue(document: { uri: { toString(): string } }, obj: { valueOf(): number }): string {
  const constructor = 1;
  const hasOwnProperty = 2;
  return document.uri.toString() + String(obj.valueOf() + constructor + hasOwnProperty);
}
