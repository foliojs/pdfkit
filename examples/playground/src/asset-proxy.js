// Shared by the playground and Vite. Always validate again on the server.
export function canProxyAsset(url) {
  if (!URL.canParse(url)) return false;
  const target = new URL(url);
  return (
    target.protocol === 'https:' &&
    target.host === 'cloud.githubusercontent.com' &&
    !target.username &&
    !target.password
  );
}
