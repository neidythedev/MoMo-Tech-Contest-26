import Calculator from "./calculator";
import feeCatalog from "@/lib/fees/fee-catalog.json";

export default function Home() {
  return <Calculator feeCatalog={feeCatalog} />;
}
