import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Isian filamen yang telanjur terpakai oleh cetakan yang dihentikan. */
export function WasteField({ id }: { id: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Filamen terbuang (g)</Label>
      <Input
        id={id}
        name="wasted"
        type="number"
        min={0}
        max={100000}
        step={0.1}
        required
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="text-xs text-ink-soft">
        Dikurangi dari stok. Isi 0 kalau belum ada yang terpakai.
      </p>
    </div>
  );
}
