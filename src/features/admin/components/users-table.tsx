"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  FingerprintIcon,
  KeyRoundIcon,
  MoreVerticalIcon,
  ShieldIcon,
  ShieldOffIcon,
  Trash2Icon,
  UserCheckIcon,
  UserXIcon,
} from "lucide-react";

import { adminRemovePasskeys, setUserDisabled, setUserRole } from "@/features/admin/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ResetPasswordDialog } from "@/features/admin/components/reset-password-dialog";
import { DeleteUserDialog } from "@/features/admin/components/delete-user-dialog";
import { useServerAction } from "@/hooks/use-server-action";
import { useConfirm } from "@/components/confirm";

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  role: "ADMIN" | "USER";
  disabled: boolean;
  hasPassword: boolean;
  passkeys: number;
  createdAt: string;
};

export function UsersTable({
  users,
  currentUserId,
}: {
  users: UserRow[];
  currentUserId: string;
}) {
  const [isPending, startTransition] = useServerAction();
  const confirm = useConfirm();
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  function run(action: () => Promise<void>, successMessage: string) {
    startTransition(async () => {
      await action();
      toast.success(successMessage);
    });
  }

  return (
    <>
      <ul className="flex flex-col divide-y rounded-lg border">
        {users.map((user) => {
          const isSelf = user.id === currentUserId;
          return (
            <li
              key={user.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex flex-col">
                <span className="text-sm font-medium">
                  {user.name ?? user.email}
                  {isSelf && (
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      (you)
                    </span>
                  )}
                </span>
                {user.email && user.name && (
                  <span className="text-xs text-muted-foreground">
                    {user.email}
                  </span>
                )}
                {user.passkeys > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {user.passkeys} {user.passkeys === 1 ? "passkey" : "passkeys"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={user.role === "ADMIN" ? "default" : "secondary"}>
                  {user.role === "ADMIN" ? "Admin" : "User"}
                </Badge>
                <Badge variant="outline">
                  {user.hasPassword ? "Email" : "Discord"}
                </Badge>
                {user.disabled && <Badge variant="destructive">Disabled</Badge>}

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={isPending}
                      aria-label={`Actions for ${user.name ?? user.email}`}
                    >
                      <MoreVerticalIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {user.role === "USER" ? (
                      <DropdownMenuItem
                        onSelect={() =>
                          run(() => setUserRole(user.id, "ADMIN"), "Promoted to admin.")
                        }
                      >
                        <ShieldIcon /> Make admin
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onSelect={() =>
                          run(
                            () => setUserRole(user.id, "USER"),
                            "Admin rights removed.",
                          )
                        }
                      >
                        <ShieldOffIcon /> Remove admin
                      </DropdownMenuItem>
                    )}
                    {user.hasPassword && (
                      <DropdownMenuItem onSelect={() => setResetTarget(user)}>
                        <KeyRoundIcon /> Reset password
                      </DropdownMenuItem>
                    )}
                    {user.passkeys > 0 && !isSelf && (
                      <DropdownMenuItem
                        onSelect={async () => {
                          const name = user.name ?? user.email ?? "this person";
                          const count = user.passkeys === 1 ? "their passkey" : `their ${user.passkeys} passkeys`;
                          const yes = await confirm({
                            title: `Remove ${count} and sign ${name} out everywhere?`,
                            description:
                              "Use this for a lost or stolen device. They sign in again with their password or Discord and can add new ones.",
                            confirmLabel: "Remove passkeys",
                            destructive: true,
                          });
                          if (!yes) return;
                          run(
                            () => adminRemovePasskeys(user.id).then(() => {}),
                            `Passkeys removed. ${name} is signed out everywhere.`,
                          );
                        }}
                      >
                        <FingerprintIcon /> Remove passkeys ({user.passkeys})
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    {user.disabled ? (
                      <DropdownMenuItem
                        onSelect={() =>
                          run(
                            () => setUserDisabled(user.id, false),
                            "Account re-enabled.",
                          )
                        }
                      >
                        <UserCheckIcon /> Enable account
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={isSelf}
                        onSelect={() =>
                          run(
                            () => setUserDisabled(user.id, true),
                            "Account disabled.",
                          )
                        }
                      >
                        <UserXIcon /> Disable account
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={isSelf}
                      onSelect={() => setDeleteTarget(user)}
                    >
                      <Trash2Icon /> Delete account
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          );
        })}
      </ul>

      <ResetPasswordDialog
        user={resetTarget}
        onOpenChange={(open) => !open && setResetTarget(null)}
      />
      <DeleteUserDialog
        user={deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      />
    </>
  );
}
