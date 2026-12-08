import { shell } from "./shell";

export function App() {
  return (
    <main>
      <h1>The shell is up.</h1>
      <p>Service name: {shell.serviceName}</p>
      <p>API address: {shell.apiBaseUrl}</p>
      <p>This story has no feature screens.</p>
    </main>
  );
}
