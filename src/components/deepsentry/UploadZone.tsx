import { useRef, useState } from "react";
import { FileAudio, FileImage, FileVideo, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MAX_FILE_MB } from "@/lib/forensics/pipeline";

export function UploadZone({ onFile, disabled }: { onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f && !disabled) onFile(f);
      }}
      className={cn(
        "panel relative overflow-hidden p-8 text-center transition-all sm:p-10",
        drag && "border-primary shadow-glow",
      )}
    >
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative">
        <div className="mx-auto grid size-16 place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary animate-pulse-ring">
          <UploadCloud className="size-7" />
        </div>
        <h2 className="mt-5 text-xl font-semibold">Drop a file to scan</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          Video, audio or image — up to {MAX_FILE_MB} MB. Sampled frames and bounded audio chunks go to the trained models. If your browser cannot decode a video, an optional compatibility upload (up to 2 MiB) requires your permission.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {[
            { icon: FileVideo, label: "MP4 · MOV · WEBM" },
            { icon: FileAudio, label: "MP3 · WAV · M4A" },
            { icon: FileImage, label: "JPG · PNG · WEBP" },
          ].map(({ icon: Icon, label }) => (
            <span
              key={label}
              className="flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 font-mono text-[11px] text-muted-foreground"
            >
              <Icon className="size-3.5 text-primary" /> {label}
            </span>
          ))}
        </div>
        <Button
          variant="hero"
          size="xl"
          className="mt-7"
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          <UploadCloud /> Choose file
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/*,video/*,audio/*"
          className="hidden"
          aria-label="Upload media file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
