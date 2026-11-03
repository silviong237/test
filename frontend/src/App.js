import "@/App.css";
import { Toaster } from "@/components/ui/sonner";
import Copilot from "@/pages/Copilot";

function App() {
  return (
    <div className="App dark">
      <Copilot />
      <Toaster position="bottom-left" theme="dark" />
    </div>
  );
}

export default App;
