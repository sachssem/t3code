import { useState } from "react";
import { T } from "gt-react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

// The popup unmounts when closed, so each open starts with an empty name.
function SaveProjectSetForm(props: { readonly onSave: (name: string) => void }) {
  const [name, setName] = useState("");
  const trimmed = name.trim();
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed !== "") props.onSave(trimmed);
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <T>Save selection as group</T>
        </DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-1.5">
          <Label htmlFor="sidebar-project-set-name">
            <T>Name</T>
          </Label>
          <Input
            id="sidebar-project-set-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
          />
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          <T>Cancel</T>
        </DialogClose>
        <Button type="submit" disabled={trimmed === ""}>
          <T>Save</T>
        </Button>
      </DialogFooter>
    </form>
  );
}

export function SaveProjectSetDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave: (name: string) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-sm">
        <SaveProjectSetForm onSave={props.onSave} />
      </DialogPopup>
    </Dialog>
  );
}
