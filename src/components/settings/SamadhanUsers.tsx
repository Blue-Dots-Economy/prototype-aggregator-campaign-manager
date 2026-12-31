import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addSamadhanUser, listSamadhanUsers, resetSamadhanPassword } from "@/lib/samadhan-users.functions";

const EMPTY = { email: "", name: "", password: "" };

/** Samadhan logins add Samadhan logins and reset their passwords; the server refuses any other account. */
export function SamadhanUsers() {
  const qc = useQueryClient();
  const listFn = useServerFn(listSamadhanUsers), addFn = useServerFn(addSamadhanUser), resetFn = useServerFn(resetSamadhanPassword);
  const users = useQuery({ queryKey: ["samadhan-users"], queryFn: () => listFn(), retry: false });
  const [mode, setMode] = useState<"add" | "reset" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const adding = mode === "add";

  const save = useMutation({
    mutationFn: () => adding ? addFn({ data: form }) : resetFn({ data: { email: form.email, password: form.password } }),
    onSuccess: () => {
      toast.success(adding ? "User added. Send them the password; they set their own when they sign in." : "Password reset. Send them the new one; they set their own when they sign in.");
      close();
      void qc.invalidateQueries({ queryKey: ["samadhan-users"] });
    },
  });
  const open = (m: "add" | "reset", email = "") => { save.reset(); setForm({ ...EMPTY, email }); setShow(false); setMode(m); };
  const close = () => { setMode(null); setForm(EMPTY); };
  const submit = (e: FormEvent) => { e.preventDefault(); if (!save.isPending) save.mutate(); };

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <div className="mr-auto min-w-0">
        <h1 className="text-2xl font-bold sm:text-3xl">Users</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Everyone with a Samadhan login. They all see the same pages as you.</p>
      </div>
      <Button className="h-11 md:h-9" disabled={!users.data} onClick={() => open("add")}>Add user</Button>
    </div>

    {users.isError ? <p role="alert" className="rounded-md border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
      {users.error instanceof Error ? users.error.message : "Could not load users."} <Button variant="link" onClick={() => void users.refetch()}>Retry</Button>
    </p> : <div className="overflow-x-auto rounded-md border bg-card"><Table>
      <TableHeader><TableRow><TableHead>Email</TableHead><TableHead className="hidden sm:table-cell">Name</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
      <TableBody>
        {!users.data ? <TableRow><TableCell colSpan={4}><Skeleton className="h-24 w-full" /></TableCell></TableRow> : users.data.map((u) => <TableRow key={u.email}>
          <TableCell className="break-all font-medium">{u.email}</TableCell>
          <TableCell className="hidden sm:table-cell">{u.name || "–"}</TableCell>
          <TableCell className={u.active && u.hasPassword ? "text-muted-foreground" : "text-red-600 dark:text-red-400"}>{!u.active ? "Switched off" : !u.hasPassword ? "No password set" : u.temporary ? "Not set their own password yet" : "Active"}</TableCell>
          <TableCell className="text-right"><Button variant="outline" size="sm" className="h-11 md:h-8" aria-label={`${u.hasPassword ? "Reset" : "Set"} password for ${u.email}`} onClick={() => open("reset", u.email)}>{u.hasPassword ? "Reset password" : "Set password"}</Button></TableCell>
        </TableRow>)}
      </TableBody>
    </Table></div>}

    <Dialog open={!!mode} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{adding ? "Add user" : "Reset password"}</DialogTitle>
            <DialogDescription className="break-words">{adding ? "They get the same access as you." : `For ${form.email}. Their old password stops working.`}</DialogDescription>
          </DialogHeader>
          {adding && <>
            <div><Label htmlFor="su-email">Email</Label><Input id="su-email" type="email" required autoComplete="off" className="mt-1" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label htmlFor="su-name">Name (optional)</Label><Input id="su-name" autoComplete="off" maxLength={100} className="mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          </>}
          <div>
            <Label htmlFor="su-pass">Temporary password</Label>
            <div className="relative mt-1">
              <Input id="su-pass" type={show ? "text" : "password"} required minLength={8} maxLength={72} autoComplete="new-password" aria-describedby="su-pass-help" className="pr-11" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </div>
            <p id="su-pass-help" className="mt-1 text-xs text-muted-foreground">At least 8 characters. No email is sent, so send it to them yourself. They must set their own when they first sign in.</p>
          </div>
          {save.isError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{save.error instanceof Error ? save.error.message : "Could not save. Try again."}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={close}>Cancel</Button>
            <Button type="submit" className="h-11 md:h-9" disabled={save.isPending}>{save.isPending ? "Saving…" : adding ? "Add user" : "Reset password"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
