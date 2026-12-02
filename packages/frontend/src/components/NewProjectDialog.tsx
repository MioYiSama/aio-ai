import { Button } from "@ui-sdk/solid/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import { createSignal, onCleanup, Show } from "solid-js";

import { useCreateProject } from "../lib/queries";
import { m } from "../paraglide/messages.js";
import { PlusIcon } from "./icons";
import { dialogBackdrop, dialogContent, iconButton, pressable } from "./styles";

export function NewProjectDialog() {
  const [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal("");
  const createProject = useCreateProject();

  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  return (
    <Dialog
      open={open()}
      onOpenChange={(next) => {
        if (next) {
          setName("");
          createProject.reset();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger aria-label={m.new_project()} class={iconButton}>
        <PlusIcon class="size-4 shrink-0" />
      </DialogTrigger>
      <DialogBackdrop class={dialogBackdrop} />
      <DialogContent class={dialogContent}>
        <DialogTitle class="text-base font-semibold">{m.new_project()}</DialogTitle>
        <form
          class="flex flex-col gap-6"
          onSubmit={async (event) => {
            event.preventDefault();
            if (createProject.isPending) return;
            // A failure shows through createProject.isError.
            const project = await createProject.mutate({ name: name() }).catch(() => null);
            if (!disposed && project) setOpen(false);
          }}
        >
          <Field invalid={createProject.isError ? true : undefined}>
            <FieldLabel>{m.project_name()}</FieldLabel>
            <Input
              required
              autocomplete="off"
              value={name()}
              onValueChange={(value) => {
                setName(value);
                createProject.reset();
              }}
            />
            <Show when={createProject.isError}>
              <FieldError match>{m.create_project_failed()}</FieldError>
            </Show>
          </Field>
          <div class="flex justify-end gap-2">
            <DialogClose class={pressable}>{m.cancel()}</DialogClose>
            <Button
              type="submit"
              data-variant="solid"
              class={pressable}
              disabled={createProject.isPending}
            >
              {m.create()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
