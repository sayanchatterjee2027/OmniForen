import { Cpu, Fingerprint, ScanFace, Waves } from "lucide-react";

const STEPS = [
  { icon: Fingerprint, title: "Fingerprint", body: "We record a SHA-256 fingerprint so your evidence can't be disputed later." },
  { icon: ScanFace, title: "Pixel forensics", body: "Compression-error and noise maps highlight possible anomalies for supporting review." },
  { icon: Waves, title: "Voice forensics", body: "Pitch, spectrum and silence patterns provide supporting audio diagnostics." },
  { icon: Cpu, title: "Trained models", body: "The trained visual and audio classifiers report independent verdicts. The other checks are supporting indicators." },
];

export function HowItWorks() {
  return (
    <section id="how" className="no-print mx-auto max-w-7xl px-4 py-20 sm:px-6">
      <p className="eyebrow">How it works</p>
      <h2 className="mt-2 max-w-xl text-3xl font-bold sm:text-4xl">Independent model verdicts with supporting checks.</h2>
      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(({ icon: Icon, title, body }, i) => (
          <div key={title} className="bg-panel p-6">
            <div className="flex items-center justify-between">
              <Icon className="size-6 text-primary" />
              <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
            </div>
            <h3 className="mt-6 text-lg font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
