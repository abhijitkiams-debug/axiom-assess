import SignaturePad from "@/components/SignaturePad";
import { Field } from "@/components/ui";

/** What signing a letter takes. signatureFrom reads it. */
export default function SignFields({ name }: { name: string }) {
  return (
    <>
      <Field label={`Your full name: ${name}`}><input name="typedName" className="input max-w-md" maxLength={200} autoComplete="name" required /></Field>
      <div>
        <p className="label">Signature (optional)</p>
        <SignaturePad name="drawn" />
        <p className="mt-1 text-sm text-ink-500">Draw it here if you like. Your typed name signs the letter either way.</p>
      </div>
      <Field label="Your Axiom password"><input name="password" type="password" className="input max-w-md" maxLength={200} autoComplete="current-password" required /></Field>
    </>
  );
}
