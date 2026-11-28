import "@/App.css";
import { Toaster } from "@/components/ui/sonner";
import Copilot from "@/pages/Copilot";
import LiveOverlay from "@/pages/LiveOverlay";

const isOverlay = new URLSearchParams(window.location.search).has("overlay");

function App() {
  if (isOverlay) return <LiveOverlay />;
  return (
    <div className="App dark">
      <Copilot />
      <Toaster position="bottom-left" theme="dark" />
    </div>
  );
}

export default App;
