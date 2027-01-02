import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/EmptyState";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
  listAppUsers,
  upsertAppUser,
  setAppUserActive,
  type AppUser,
} from "@/lib/app-users.functions";

const ROLE_OPTIONS = [
  { value: "admin", label: "Admin" },
  { value: "jfc", label: "JFC" },
  { value: "jfc_readonly", label: "JFC (read-only)" },
  { value: "hhh", label: "HHH (all UP, read-only)" },
  { value: "samadhan", label: "Samadhan (all UP, read-only)" },
  { value: "voicera", label: "VoiceEra" },
  { value: "owner", label: "Owner" },
  { value: "coordinator", label: "Coordinator" },
  { value: "ecosystem", label: "Ecosystem" },
  { value: "user", label: "Reviewer" },
];

const NONE = "__none__";

/** Keeps a stored value that is not in the fixed list (e.g. district "Ghaziabad"), so Edit never shows a blank select. */
function ExtraItem({ value, known }: { value: string; known: string[] }) {
  return value !== NONE && !known.includes(value) ? <SelectItem value={value}>{value}</SelectItem> : null;
}

type FormState = {
  email: string;
  name: string;
  role: string;
  district: string;
  program: string;
  node_type: string;
  node_name: string;
  password: string;
  active: boolean;
};

const EMPTY: FormState = {
  email: "",
  name: "",
  role: "user",
  district: NONE,
  program: NONE,
  node_type: NONE,
  node_name: "",
  password: "",
  active: true,
};

/** `confirmDeactivate` asks before deactivating and refuses to deactivate the last active admin. */
const DISTRICT_NAME: Record<string, string> = { GZB: "Ghaziabad", KA: "Hubli-Dharwad" };

export function UsersRolesSection({ confirmDeactivate = false }: { confirmDeactivate?: boolean } = {}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listAppUsers);
  const upsertFn = useServerFn(upsertAppUser);
  const activeFn = useServerFn(setAppUserActive);

  const { data: users, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["app-users"],
    queryFn: () => listFn(),
  });

  const [open, setOpen] = useState(false);
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [showPass, setShowPass] = useState(false);
  // The target stays set while the dialog fades out, so its text never goes blank.
  const [confirming, setConfirming] = useState<AppUser | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ["app-users"] });

  const save = useMutation({
    mutationFn: async () => {
      const email = form.email.trim().toLowerCase();
      if (!editingEmail && (users ?? []).some((u) => u.email.trim().toLowerCase() === email)) {
        throw new Error("A user with this email already exists. Use Edit instead.");
      }
      return upsertFn({
        data: {
          user: {
            // Edits must keep the stored (case-sensitive) email, or the upsert adds a duplicate row.
            email: editingEmail ?? email,
            name: form.name,
            role: form.role,
            district: form.district === NONE ? "" : form.district,
            program: form.program === NONE ? "" : form.program,
            node_type: form.node_type === NONE ? "" : form.node_type,
            node_name: form.node_name,
            password: form.password || undefined,
            active: form.active,
          },
        },
      });
    },
    onSuccess: () => {
      toast.success(editingEmail ? "User updated" : "User added");
      setOpen(false);
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save user"),
  });

  const toggleActive = useMutation({
    mutationFn: (v: { email: string; active: boolean }) => activeFn({ data: v }),
    onSuccess: (_d, v) => {
      toast.success(v.active ? "User reactivated" : "User deactivated");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to update user"),
  });

  const openAdd = () => {
    setEditingEmail(null);
    setForm(EMPTY);
    setShowPass(false);
    setOpen(true);
  };

  const openEdit = (u: AppUser) => {
    setEditingEmail(u.email);
    setForm({
      email: u.email,
      name: u.name ?? "",
      role: u.role,
      district: u.district || NONE,
      program: u.program || NONE,
      node_type: u.node_type || NONE,
      node_name: u.node_name ?? "",
      password: "",
      active: u.active,
    });
    setShowPass(false);
    setOpen(true);
  };

  if (isError) {
    return (
      <ErrorState
        title="Users & Roles"
        message="Users could not load. Try again in a moment."
        onRetry={() => void refetch()}
      />
    );
  }

  const hasLocked = (users ?? []).some((u) => u.locked);

  return (
    <Panel
      title={confirmDeactivate ? undefined : "Users & Roles"}
      description="Manage who can sign in and what each role can access."
    >
      <div className="mb-3 flex justify-end">
        <Button className="h-11 bg-brand text-brand-foreground hover:bg-brand/90 md:h-9" onClick={openAdd}>
          Add user
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead className="hidden md:table-cell">Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">District / Program</TableHead>
              <TableHead className="hidden md:table-cell">Node</TableHead>
              <TableHead className="hidden md:table-cell">Active</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading &&
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={i} aria-hidden>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!isLoading && (users ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-sm text-muted-foreground">
                  No users yet.
                </TableCell>
              </TableRow>
            )}
            {(users ?? []).map((u) => (
              <TableRow key={u.email}>
                <TableCell className="font-mono text-xs">
                  <span className="break-all">{u.email}</span>
                  {!u.active && (
                    <Badge variant="outline" className="ml-2 font-sans text-[10px] text-muted-foreground">
                      Inactive
                    </Badge>
                  )}
                  {u.name && <div className="mt-0.5 font-sans text-xs text-muted-foreground md:hidden">{u.name}</div>}
                </TableCell>
                <TableCell className="hidden text-sm md:table-cell">{u.name || "—"}</TableCell>
                <TableCell>
                  <Badge variant="secondary" className="whitespace-normal bg-brand-soft text-brand">
                    {ROLE_OPTIONS.find((r) => r.value === u.role)?.label ?? u.role}
                  </Badge>
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                  {[u.district ? DISTRICT_NAME[u.district] ?? u.district : null, u.program].filter(Boolean).join(" · ") || "—"}
                </TableCell>
                <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                  {[u.node_type, u.node_name].filter(Boolean).join(" · ") || "—"}
                </TableCell>
                <TableCell className="hidden text-xs md:table-cell">{u.active ? "Yes" : "No"}</TableCell>
                <TableCell className="text-right">
                  {u.locked ? (
                    <span className="text-xs text-muted-foreground" title="Legacy and ecosystem logins can't be changed here.">Locked</span>
                  ) : (
                  <div className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">
                  <Button variant="ghost" size="sm" className="min-h-11 sm:min-h-0" aria-label={`Edit ${u.email}`} onClick={() => openEdit(u)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-11 sm:min-h-0"
                    aria-label={`${u.active ? "Deactivate" : "Reactivate"} ${u.email}`}
                    disabled={toggleActive.isPending}
                    onClick={() => {
                      if (confirmDeactivate && u.active) {
                        if (u.role === "admin" && (users ?? []).filter((x) => x.role === "admin" && x.active).length <= 1) {
                          toast.error("This is the last active admin. Make someone else admin first.");
                          return;
                        }
                        setConfirming(u);
                        setConfirmOpen(true);
                        return;
                      }
                      toggleActive.mutate({ email: u.email, active: !u.active });
                    }}
                  >
                    {u.active ? "Deactivate" : "Reactivate"}
                  </Button>
                  </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hasLocked && (
        <p className="mt-2 text-xs text-muted-foreground">
          Locked: legacy and ecosystem logins can't be changed here.
        </p>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate this user?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-mono">{confirming?.email}</span> will not be able to sign in until reactivated.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirming) toggleActive.mutate({ email: confirming.email, active: false });
              }}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingEmail ? "Edit user" : "Add user"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="u-email" className="text-xs">Email</Label>
              <Input
                id="u-email"
                value={form.email}
                disabled={!!editingEmail}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 font-mono text-base md:text-xs"
                placeholder="person@bluedots.com"
              />
            </div>
            <div>
              <Label htmlFor="u-name" className="text-xs">Name</Label>
              <Input
                id="u-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="u-role" className="text-xs">Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger id="u-role" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {/* Ecosystem logins are hands off: the server refuses to make one. */}
                  {ROLE_OPTIONS.filter((r) => r.value !== "ecosystem").map((r) => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                  <ExtraItem value={form.role} known={ROLE_OPTIONS.map((r) => r.value)} />
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="u-district" className="text-xs">District</Label>
              <Select value={form.district} onValueChange={(v) => setForm({ ...form, district: v })}>
                <SelectTrigger id="u-district" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  <SelectItem value="KA">Hubli-Dharwad</SelectItem>
                  <SelectItem value="GZB">Ghaziabad</SelectItem>
                  <ExtraItem value={form.district} known={["KA", "GZB"]} />
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="u-program" className="text-xs">Program</Label>
              <Select value={form.program} onValueChange={(v) => setForm({ ...form, program: v })}>
                <SelectTrigger id="u-program" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  <SelectItem value="KKB">KKB</SelectItem>
                  <SelectItem value="DKB">DKB</SelectItem>
                  <ExtraItem value={form.program} known={["KKB", "DKB"]} />
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="u-node-type" className="text-xs">Node type</Label>
              <Select value={form.node_type} onValueChange={(v) => setForm({ ...form, node_type: v })}>
                <SelectTrigger id="u-node-type" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  <SelectItem value="College">College</SelectItem>
                  <SelectItem value="Association">Association</SelectItem>
                  <ExtraItem value={form.node_type} known={["College", "Association"]} />
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="u-node" className="text-xs">Node name</Label>
              <Input
                id="u-node"
                value={form.node_name}
                onChange={(e) => setForm({ ...form, node_name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="u-pass" className="text-xs">Password</Label>
              <div className="relative mt-1">
                <Input
                  id="u-pass"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="pr-10"
                  placeholder={editingEmail ? "Leave blank to keep existing password" : "At least 8 characters"}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  aria-pressed={showPass}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="sm:col-span-2 flex items-center gap-2">
              <Switch
                id="u-active"
                checked={form.active}
                onCheckedChange={(v) => setForm({ ...form, active: v })}
              />
              <Label htmlFor="u-active" className="text-xs">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-11 md:h-9" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              className="h-11 bg-brand text-brand-foreground hover:bg-brand/90 md:h-9"
              disabled={save.isPending || !form.email.trim()}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Saving…" : "Save user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
