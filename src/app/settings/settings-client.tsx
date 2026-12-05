"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Company } from "@prisma/client";

import { Field } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  companySchema,
  changePasswordSchema,
  type CompanyInput,
  type ChangePasswordInput,
} from "@/lib/validations";
import {
  saveCompany,
  changeOwnPassword,
} from "@/app/actions/settings";

// ---------------- Company profile ----------------

function CompanyCard({ company, isAdmin }: { company: Company; isAdmin: boolean }) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CompanyInput>({
    resolver: zodResolver(companySchema),
    defaultValues: {
      name: company?.name ?? "",
      email: company?.email ?? "",
      phone: company?.phone ?? "",
      address: company?.address ?? "",
      dutyRegistrationNumber: company?.dutyRegistrationNumber ?? "",
      notes: company?.notes ?? "",
    },
  });

  async function onSubmit(values: CompanyInput) {
    const res = await saveCompany(values);
    if (res.ok) {
      toast.success("Company profile saved");
      router.refresh();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Company profile</CardTitle>
        <CardDescription>Your brewery&rsquo;s details.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <fieldset disabled={!isAdmin || isSubmitting} className="space-y-4">
            <Field label="Company name" required error={errors.name?.message}>
              <Input {...register("name")} placeholder="Macintosh Ales" />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Email" error={errors.email?.message}>
                <Input {...register("email")} type="email" />
              </Field>
              <Field label="Phone" error={errors.phone?.message}>
                <Input {...register("phone")} />
              </Field>
            </div>
            <Field label="Address" error={errors.address?.message}>
              <Textarea {...register("address")} rows={2} />
            </Field>
            <Field
              label="HMRC duty registration number"
              hint="Your alcohol producer / approval reference (optional)."
              error={errors.dutyRegistrationNumber?.message}
            >
              <Input {...register("dutyRegistrationNumber")} />
            </Field>
            <Field label="Notes" error={errors.notes?.message}>
              <Textarea {...register("notes")} rows={2} />
            </Field>
          </fieldset>
          {isAdmin && (
            <div className="flex justify-end">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : "Save profile"}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

// ---------------- Change my password ----------------

function ChangePasswordCard() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: ChangePasswordInput) {
    const res = await changeOwnPassword(values);
    if (res.ok) {
      toast.success("Password changed");
      reset();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your password</CardTitle>
        <CardDescription>Change the password you sign in with.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field
            label="Current password"
            required
            error={errors.currentPassword?.message}
          >
            <Input
              {...register("currentPassword")}
              type="password"
              autoComplete="current-password"
            />
          </Field>
          <Field
            label="New password"
            hint="At least 8 characters."
            required
            error={errors.newPassword?.message}
          >
            <Input
              {...register("newPassword")}
              type="password"
              autoComplete="new-password"
            />
          </Field>
          <Field
            label="Confirm new password"
            required
            error={errors.confirmPassword?.message}
          >
            <Input
              {...register("confirmPassword")}
              type="password"
              autoComplete="new-password"
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Change password"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function SettingsClient({
  children,
  company,
  isAdmin,
}: {
  children: React.ReactNode;
  company: Company;
  isAdmin: boolean;
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <CompanyCard company={company} isAdmin={isAdmin} />
        <ChangePasswordCard />
      </div>
      {children}
    </div>
  );
}
