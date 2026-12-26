import { Header } from "@/components/layout/header";
import { CollectionClient } from "./collection-client";

export const dynamic = "force-dynamic";

export default function CollectionPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6">
        <CollectionClient />
      </main>
    </div>
  );
}
