// Vite "?raw" imports in tests.
declare module "*?raw" {
  const content: string;
  export default content;
}
