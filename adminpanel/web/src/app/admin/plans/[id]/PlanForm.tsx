'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useFieldArray, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plan } from '@/types';
import { getErrorMessage } from '@/lib/errors';
import { Plus, Trash2 } from 'lucide-react';
import { savePlan } from './actions';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().nullable().optional(),
);

const planSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  slug: z.string().min(1, 'Slug is required'),
  description: z.string().optional(),
  monthlyPrice: z.coerce.number().min(0),
  yearlyPrice: z.coerce.number().min(0),
  monthlyCompareAtPrice: optionalNumber,
  yearlyCompareAtPrice: optionalNumber,
  yearlyBadgeText: z.string().optional(),
  trialDays: optionalNumber,
  monthlyProviderPlanId: z.string().optional(),
  yearlyProviderPlanId: z.string().optional(),
  currency: z.string().default('INR'),
  status: z.string().default('ACTIVE'),
  features: z
    .array(
      z.object({
        featureKey: z.string().min(1, 'Feature key is required'),
        enabled: z.boolean().default(true),
      }),
    )
    .optional(),
  limits: z
    .array(
      z.object({
        key: z.string().min(1, 'Limit key is required'),
        value: z.coerce.number().min(0, 'Limit must be positive'),
      }),
    )
    .optional(),
});

type PlanFormValues = z.infer<typeof planSchema>;

interface PlanFormProps {
  initialData?: Plan;
}

export default function PlanForm({ initialData }: PlanFormProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<PlanFormValues>({
    resolver: zodResolver(planSchema) as unknown as Resolver<PlanFormValues>,
    defaultValues: initialData
      ? {
          name: initialData.name,
          slug: initialData.slug,
          description: initialData.description || '',
          monthlyPrice: initialData.monthlyPrice ? parseFloat(initialData.monthlyPrice) : 0,
          yearlyPrice: initialData.yearlyPrice ? parseFloat(initialData.yearlyPrice) : 0,
          monthlyCompareAtPrice: initialData.monthlyCompareAtPrice
            ? parseFloat(initialData.monthlyCompareAtPrice)
            : null,
          yearlyCompareAtPrice: initialData.yearlyCompareAtPrice
            ? parseFloat(initialData.yearlyCompareAtPrice)
            : null,
          yearlyBadgeText: initialData.yearlyBadgeText ?? 'BEST VALUE',
          trialDays: initialData.trialDays ?? null,
          monthlyProviderPlanId: initialData.monthlyProviderPlanId || '',
          yearlyProviderPlanId: initialData.yearlyProviderPlanId || '',
          currency: initialData.currency || 'INR',
          status: initialData.status,
          features:
            initialData.features?.map((f) => ({ featureKey: f.featureKey, enabled: f.enabled })) || [],
          limits: initialData.limits?.map((l) => ({ key: l.key, value: l.value })) || [],
        }
      : {
          name: '',
          slug: '',
          description: '',
          monthlyPrice: 99,
          yearlyPrice: 1199,
          monthlyCompareAtPrice: 199,
          yearlyCompareAtPrice: 2398,
          yearlyBadgeText: 'BEST VALUE',
          trialDays: 15,
          monthlyProviderPlanId: '',
          yearlyProviderPlanId: '',
          currency: 'INR',
          status: 'ACTIVE',
          features: [],
          limits: [],
        },
  });

  const { fields: featureFields, append: appendFeature, remove: removeFeature } = useFieldArray({
    control: form.control,
    name: 'features',
  });

  const { fields: limitFields, append: appendLimit, remove: removeLimit } = useFieldArray({
    control: form.control,
    name: 'limits',
  });

  const watchedMonthly = Number(form.watch('monthlyPrice') || 0);
  const watchedMonthlyCompare = Number(form.watch('monthlyCompareAtPrice') || 0);
  const watchedYearly = Number(form.watch('yearlyPrice') || 0);
  const watchedYearlyCompare = Number(form.watch('yearlyCompareAtPrice') || 0);

  const monthlyPct =
    watchedMonthlyCompare > watchedMonthly && watchedMonthly > 0
      ? Math.round(((watchedMonthlyCompare - watchedMonthly) / watchedMonthlyCompare) * 100)
      : 0;
  const yearlyPct =
    watchedYearlyCompare > watchedYearly && watchedYearly > 0
      ? Math.round(((watchedYearlyCompare - watchedYearly) / watchedYearlyCompare) * 100)
      : 0;

  const onSubmit = async (values: PlanFormValues) => {
    setError(null);
    try {
      const isEditing = !!initialData;
      const { slug, ...rest } = values;
      const payload = {
        ...rest,
        ...(isEditing ? {} : { slug }),
        limits: values.limits?.map((l) => ({ key: l.key, limit: l.value })),
      };

      const res = await savePlan(isEditing ? initialData.id : null, payload);
      if (res.error) {
        setError(res.error);
        return;
      }

      router.push('/admin/plans');
      router.refresh();
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="space-y-8 bg-white p-6 shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl"
    >
      {error && <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{error}</div>}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium text-gray-700">Plan Name</label>
          <input
            {...form.register('name')}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-blue-500"
          />
          {form.formState.errors.name && (
            <p className="mt-1 text-sm text-red-600">{form.formState.errors.name.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Slug</label>
          <input
            {...form.register('slug')}
            disabled={!!initialData}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm disabled:bg-gray-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700">Description</label>
          <input
            {...form.register('description')}
            placeholder="Shown in billing details"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Currency</label>
          <select
            {...form.register('currency')}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm bg-white"
          >
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Status</label>
          <select
            {...form.register('status')}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm bg-white"
          >
            <option value="ACTIVE">Active (Live in App)</option>
            <option value="INACTIVE">Inactive</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        {/* Pricing */}
        <div className="p-4 rounded-lg bg-gray-50 border border-gray-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-gray-900">Monthly Pricing</h4>
            {monthlyPct > 0 && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                Save {monthlyPct}%
              </span>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">Selling Price (₹/mo)</label>
            <input
              type="number"
              step="0.01"
              {...form.register('monthlyPrice')}
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Original / Crossed-out Price (Optional)
            </label>
            <input
              type="number"
              step="0.01"
              {...form.register('monthlyCompareAtPrice')}
              placeholder="e.g. 199"
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Razorpay Monthly Plan ID (Optional)
            </label>
            <input
              {...form.register('monthlyProviderPlanId')}
              placeholder="plan_..."
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="p-4 rounded-lg bg-amber-50/50 border border-amber-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-gray-900">Yearly Pricing</h4>
            {yearlyPct > 0 && (
              <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                Save {yearlyPct}%
              </span>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">Selling Price (₹/yr)</label>
            <input
              type="number"
              step="0.01"
              {...form.register('yearlyPrice')}
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Original / Crossed-out Price (Optional)
            </label>
            <input
              type="number"
              step="0.01"
              {...form.register('yearlyCompareAtPrice')}
              placeholder="e.g. 2398"
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Razorpay Yearly Plan ID (Optional)
            </label>
            <input
              {...form.register('yearlyProviderPlanId')}
              placeholder="plan_..."
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Yearly Card Badge Text</label>
          <input
            {...form.register('yearlyBadgeText')}
            placeholder="BEST VALUE"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">
            Free Trial Days for This Plan (Optional)
          </label>
          <input
            type="number"
            min={1}
            max={3650}
            {...form.register('trialDays')}
            placeholder="Leave empty for Global Settings default"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="border-t pt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-gray-900">Features</h3>
          <button
            type="button"
            onClick={() => appendFeature({ featureKey: '', enabled: true })}
            className="inline-flex items-center text-sm font-medium text-blue-600 hover:text-blue-500"
          >
            <Plus className="w-4 h-4 mr-1" /> Add Feature
          </button>
        </div>
        <div className="mt-4 space-y-4">
          {featureFields.map((field, index) => (
            <div key={field.id} className="flex items-center gap-4">
              <input
                {...form.register(`features.${index}.featureKey` as const)}
                placeholder="Feature Key"
                className="block flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm"
              />
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  {...form.register(`features.${index}.enabled` as const)}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600"
                />
                Enabled
              </label>
              <button
                type="button"
                onClick={() => removeFeature(index)}
                className="text-red-500 hover:text-red-700"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t pt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-gray-900">Limits</h3>
          <button
            type="button"
            onClick={() => appendLimit({ key: '', value: 0 })}
            className="inline-flex items-center text-sm font-medium text-blue-600 hover:text-blue-500"
          >
            <Plus className="w-4 h-4 mr-1" /> Add Limit
          </button>
        </div>
        <div className="mt-4 space-y-4">
          {limitFields.map((field, index) => (
            <div key={field.id} className="flex items-center gap-4">
              <input
                {...form.register(`limits.${index}.key` as const)}
                placeholder="Limit Key"
                className="block flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm"
              />
              <input
                type="number"
                {...form.register(`limits.${index}.value` as const)}
                placeholder="Value"
                className="block w-32 rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm"
              />
              <button
                type="button"
                onClick={() => removeLimit(index)}
                className="text-red-500 hover:text-red-700"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t pt-6 flex justify-end">
        <button
          type="submit"
          disabled={form.formState.isSubmitting}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
        >
          {form.formState.isSubmitting ? 'Saving...' : 'Save Plan'}
        </button>
      </div>
    </form>
  );
}
