import { useRef, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { PlanVersion } from "@fitbud/contracts";
import { inferPlanTemplateType } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { Text } from "../../components/Text";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";

/** Keeps a client's plan as a template. Later changes to either don't touch the other. */
export function SaveTemplateSheet({
  visible,
  version,
  title,
  onDismiss,
  onSaved,
}: {
  visible: boolean;
  version: PlanVersion;
  title: string;
  onDismiss: () => void;
  onSaved: () => void;
}) {
  const { api } = useAuth();
  const [name, setName] = useState(title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(visible);
  // One key per name: a retry after a lost answer never saves it twice.
  const key = useRef({ name: "", value: "" });
  if (open !== visible) {
    setOpen(visible);
    if (visible) {
      setName(title);
      setError(null);
      key.current = { name: "", value: "" };
    }
  }

  async function save() {
    const clean = name.trim();
    if (!clean || saving) return;
    if (key.current.name !== clean) {
      key.current = { name: clean, value: createIdempotencyKey() };
    }
    setSaving(true);
    setError(null);
    try {
      await api.createPlanTemplateFromVersion(
        {
          planId: version.planId,
          versionId: version.id,
          title: clean,
          templateType: inferPlanTemplateType(version.content),
        },
        key.current.value,
      );
      onSaved();
    } catch (err) {
      reportError("client-plan.save-template", err);
      setError(userFacingMessage(err, { fallback: "Couldn't save the template. Try again." }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title="Save as a template"
      subtitle="A copy of the sessions and meals, without anything about the client."
      onDismiss={() => {
        if (!saving) onDismiss();
      }}
      footer={
        <>
          {error ? (
            <Text variant="subhead" tone="crit" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            label="Save template"
            loading={saving}
            disabled={!name.trim()}
            onPress={() => void save()}
          />
        </>
      }
    >
      <Field label="Template name" value={name} maxLength={160} onChangeText={setName} />
    </BottomSheet>
  );
}
