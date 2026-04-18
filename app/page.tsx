import type { Metadata } from "next";
import { CategorizerApp } from "@/components/categorizer-app";

export const metadata: Metadata = {
  title: "Scroll Anything",
  description: "Categorize any line-separated set of things."
};

export default function Home() {
  return <CategorizerApp />;
}
