"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { type ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Trash2, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "@/components/data-table";
import { Field } from "@/components/form-field";
import { ConfirmButton } from "@/components/confirm-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  userSchema,
  setPasswordSchema,
  type UserInput,
  type SetPasswordInput,
} from "@/lib/validations";
import { humanize } from "@/lib/utils";
import {
  createUser,
  updateUser,
  deleteUser,
  setUserPassword,
} from "@/app/actions/settings";

const ROLES = ["OWNER", "ADMIN", "BREWER", "SALES", "VIEWER"] as const;

// Team member as sent from the server: no password hash, just a flag for
// whether one is set (i.e. whether the user can sign in).
export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: (typeof ROLES)[number];
  hasPassword: boolean;
};

function UserDialog({
  user,
  isOwner,
  open,
  onOpenChange,
}: {
  user?: TeamMember;
  isOwner: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UserInput>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      role: user?.role ?? "VIEWER",
    },
  });

  async function onSubmit(values: UserInput) {
    const res = user
      ? await updateUser(user.id, values)
      : await createUser(values);
    if (res.ok) {
      toast.success(user ? "User updated" : "User added");
      reset();
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? "Edit user" : "Add user"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Name" required error={errors.name?.message}>
            <Input {...register("name")} placeholder="Dave Pullen" />
          </Field>
          <Field label="Email" required error={errors.email?.message}>
            <Input {...register("email")} type="email" placeholder="name@example.com" />
          </Field>
          <Field label="Role" required>
            <Select
              value={watch("role")}
              onValueChange={(v) => setValue("role", v as UserInput["role"])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.filter((role) => isOwner || role !== "OWNER").map((r) => (
                  <SelectItem key={r} value={r}>
                    {humanize(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SetPasswordDialog({
  user,
  open,
  onOpenChange,
}: {
  user: TeamMember;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SetPasswordInput>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { password: "" },
  });

  async function onSubmit(values: SetPasswordInput) {
    const res = await setUserPassword(user.id, values);
    if (res.ok) {
      toast.success(`Password set for ${user.name}`);
      reset();
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {user.hasPassword ? "Reset password" : "Set password"}
          </DialogTitle>
          <DialogDescription>
            {user.hasPassword
              ? `Set a new sign-in password for ${user.name}.`
              : `Give ${user.name} a password so they can sign in.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field
            label="New password"
            hint="At least 8 characters. Share it with them securely."
            required
            error={errors.password?.message}
          >
            <Input
              {...register("password")}
              type="password"
              autoComplete="new-password"
            />
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function roleVariant(role: string) {
  if (role === "OWNER") return "default" as const;
  if (role === "ADMIN") return "info" as const;
  return "secondary" as const;
}

export function UsersClient({
  users,
  isOwner,
  isAdmin,
  currentUserId,
}: {
  users: TeamMember[];
  isAdmin: boolean;
  isOwner: boolean;
  currentUserId: string;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [settingPasswordFor, setSettingPasswordFor] =
    useState<TeamMember | null>(null);

  const columns: ColumnDef<TeamMember>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        isAdmin || row.original.id === currentUserId ? (
          <Link className="font-medium hover:underline" href={{ pathname: "/users/activity", query: { user: row.original.id } }}>
            {row.original.name}
          </Link>
        ) : <span className="font-medium">{row.original.name}</span>
      ),
    },
    { accessorKey: "email", header: "Email" },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => (
        <Badge variant={roleVariant(row.original.role)}>
          {humanize(row.original.role)}
        </Badge>
      ),
    },
    {
      accessorKey: "hasPassword",
      header: "Login",
      cell: ({ row }) =>
        row.original.hasPassword ? (
          <Badge variant="success">Can sign in</Badge>
        ) : (
          <Badge variant="muted">No login</Badge>
        ),
    },
  ];

  if (isAdmin) {
    columns.push({
      id: "actions",
      header: "",
      cell: ({ row }) => (
        !isOwner && row.original.role === "OWNER" ? null : <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            title={row.original.hasPassword ? "Reset password" : "Set password"}
            onClick={() => setSettingPasswordFor(row.original)}
          >
            <KeyRound className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Edit user"
            onClick={() => setEditing(row.original)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          {row.original.id !== currentUserId && (
            <ConfirmButton
              title="Remove user?"
              description={`Remove ${row.original.name} from the team.`}
              confirmLabel="Remove"
              successMessage="User removed"
              action={() => deleteUser(row.original.id)}
              trigger={
                <Button variant="ghost" size="icon" title="Remove user">
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              }
            />
          )}
        </div>
      ),
    });
  }

  return (
    <>
      <DataTable
        columns={columns}
        data={users}
        searchPlaceholder="Search users…"
        toolbar={
          <div className="flex flex-wrap gap-2">
            <Link href="/users/activity" className={buttonVariants({ variant: "outline" })}>
              {isAdmin ? "Team activity" : "My activity"}
            </Link>
            {isAdmin && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Add user
              </Button>
            )}
          </div>
        }
      />
      {isAdmin && (
        <>
          <UserDialog
            isOwner={isOwner}
            open={createOpen}
            onOpenChange={setCreateOpen}
          />
          {editing && (
            <UserDialog
              user={editing}
              isOwner={isOwner}
              open={!!editing}
              onOpenChange={(o) => !o && setEditing(null)}
            />
          )}
          {settingPasswordFor && (
            <SetPasswordDialog
              user={settingPasswordFor}
              open={!!settingPasswordFor}
              onOpenChange={(o) => !o && setSettingPasswordFor(null)}
            />
          )}
        </>
      )}
    </>
  );
}
