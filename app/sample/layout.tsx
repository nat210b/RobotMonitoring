import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sample | Robot Monitoring",
  description: "The monitoring dashboard with simulated status-log numbers (about 10,000 results).",
};

export default function SampleLayout({ children }: LayoutProps<"/sample">) {
  return children;
}
