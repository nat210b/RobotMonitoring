"use client";

import { useState, type FormEvent } from "react";
import { Input, Select, Textarea } from "../ui";
import {
  DEFAULT_ROBOT_STATUS,
  ROBOT_LIMITS,
  ROBOT_STATUSES,
  validateRobotInput,
  type Robot,
  type RobotInput,
  type RobotInputErrors,
} from "@/app/lib/robots";
import { moveMachine, putSectionOrder } from "@/app/lib/sectionOrder";

const STATUS_OPTIONS = ROBOT_STATUSES.map((s) => ({ value: s, label: s }));

/** The section a machine belongs to, with its machines in their current order (#1 first). */
export type MachineSection = { id: string; label: string; order: string[] };

export interface RobotFormProps {
  /** Lets buttons outside the form (e.g. in the side bar footer) submit it via `form={id}`. */
  id: string;
  machineId: string;
  /** Existing record for this machine, if any. */
  robot?: Robot;
  onSaved: (robot: Robot) => void;
  onSavingChange?: (saving: boolean) => void;
  /** The machine's section: shows the "No." field (its position in the section). */
  section?: MachineSection;
  /** Called with the section's new order once a changed No. is saved. */
  onOrderSaved?: (sectionId: string, machineIds: string[]) => void;
}

/**
 * Edits the robot record of one machine and saves it with PUT /api/v1/robots/:machineId, plus the machine's
 * No. in its section, saved with PUT /api/v1/section-orders/:sectionId when it changed.
 */
export function RobotForm({ id, machineId, robot, onSaved, onSavingChange, section, onOrderSaved }: RobotFormProps) {
  const initial: RobotInput = {
    robotID: robot?.robotID ?? "",
    robotName: robot?.robotName ?? "",
    robotStatus: robot?.robotStatus ?? DEFAULT_ROBOT_STATUS,
    desc: robot?.desc ?? "",
    remark: robot?.remark ?? "",
  };
  const [values, setValues] = useState<RobotInput>(initial);
  const [errors, setErrors] = useState<RobotInputErrors>({});
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const savedNo = section ? section.order.indexOf(machineId) + 1 : 0;
  // Typed as text and kept to digits (0-9) only, so "1e2", "-1" or "2.5" can't be entered.
  const [noText, setNoText] = useState(savedNo ? String(savedNo) : "");
  const [noError, setNoError] = useState<string | undefined>();

  const set = <K extends keyof RobotInput>(key: K, value: RobotInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setMessage(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const no = Number(noText);
    if (section && savedNo > 0 && !(Number.isInteger(no) && no >= 1 && no <= section.order.length)) {
      setNoError(`Enter a whole number from 1 to ${section.order.length}.`);
      return;
    }
    const noChanged = !!section && savedNo > 0 && no !== savedNo;
    // A machine without a robot record can change just its No.: the robot is saved only once it exists or
    // its fields were touched (so Robot ID isn't demanded for a reorder).
    const untouched = (Object.keys(initial) as (keyof RobotInput)[]).every((key) => values[key] === initial[key]);
    const saveRobot = !!robot || !untouched || !noChanged;
    const checked = validateRobotInput(values);
    if (saveRobot && !checked.ok) {
      setErrors(checked.errors);
      return;
    }
    onSavingChange?.(true);
    setMessage(null);
    setNoError(undefined);
    try {
      if (saveRobot && checked.ok) {
        const res = await fetch(`/api/v1/robots/${encodeURIComponent(machineId)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(checked.value),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrors(data.fields ?? {});
          setMessage({ tone: "error", text: data.error ?? `Save failed (${res.status}).` });
          return;
        }
        setValues(checked.value);
        onSaved(data.robot);
      }
      if (noChanged && section) {
        try {
          const saved = await putSectionOrder(section.id, moveMachine(section.order, machineId, no - 1));
          onOrderSaved?.(section.id, saved.machineIds);
        } catch (err) {
          const text = err instanceof Error ? err.message : "Could not save the No.";
          setNoError(text);
          setMessage({ tone: "error", text: saveRobot ? `Robot saved, but the No. was not: ${text}` : text });
          return;
        }
      }
      setMessage({ tone: "ok", text: "Saved to database." });
    } catch {
      setMessage({ tone: "error", text: "Could not reach the server. Check your connection and try again." });
    } finally {
      onSavingChange?.(false);
    }
  };

  return (
    <form id={id} onSubmit={submit} noValidate className="flex flex-col gap-4">
      {section && savedNo > 0 && (
        <Input
          label="No."
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={String(section.order.length).length}
          value={noText}
          onChange={(e) => {
            setNoText(e.target.value.replace(/\D/g, ""));
            setNoError(undefined);
            setMessage(null);
          }}
          error={noError}
          hint={`Position in ${section.label} (1–${section.order.length})`}
          autoComplete="off"
        />
      )}
      <Input
        label="Robot ID"
        required
        value={values.robotID}
        maxLength={ROBOT_LIMITS.robotID}
        onChange={(e) => set("robotID", e.target.value)}
        error={errors.robotID}
        placeholder="e.g. RB-001"
        autoComplete="off"
      />
      <Input
        label="Robot name"
        value={values.robotName}
        maxLength={ROBOT_LIMITS.robotName}
        onChange={(e) => set("robotName", e.target.value)}
        error={errors.robotName}
        placeholder="e.g. SCARA left"
        autoComplete="off"
      />
      <Select
        label="Robot status"
        options={STATUS_OPTIONS}
        value={values.robotStatus}
        onChange={(e) => set("robotStatus", e.target.value as RobotInput["robotStatus"])}
        error={errors.robotStatus}
      />
      <Input
        label="Remark"
        value={values.remark}
        maxLength={ROBOT_LIMITS.remark}
        onChange={(e) => set("remark", e.target.value)}
        error={errors.remark}
        hint="Why the machine is off. Shown over the machine while it is off."
        placeholder="e.g. Waiting for spare part"
        autoComplete="off"
      />
      <Textarea
        label="Description"
        value={values.desc}
        maxLength={ROBOT_LIMITS.desc}
        onChange={(e) => set("desc", e.target.value)}
        error={errors.desc}
        hint={`${values.desc.length}/${ROBOT_LIMITS.desc}`}
        placeholder="Notes, faults, maintenance details…"
      />
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-brand"}>
          {message.text}
        </p>
      )}
      {robot?.updatedAt && (
        <p className="text-xs text-muted">
          Updated:{new Date(robot.updatedAt).toLocaleString()}
        </p>
      )}
    </form>
  );
}
