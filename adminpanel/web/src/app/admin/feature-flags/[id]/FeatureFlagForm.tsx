'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FeatureFlag } from '@/types';
import { getErrorMessage } from '@/lib/errors';
import { saveFeatureFlag } from './actions';

const featureFlagSchema = z.object({
  key: z.string().min(1, 'Key is required'),
  description: z.string().optional(),
  enabled: z.boolean().default(false),
});

type FeatureFlagFormValues = z.infer<typeof featureFlagSchema>;

interface FeatureFlagFormProps {
  initialData?: FeatureFlag;
}

export default function FeatureFlagForm({ initialData }: FeatureFlagFormProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<FeatureFlagFormValues>({
    resolver: zodResolver(featureFlagSchema) as unknown as Resolver<FeatureFlagFormValues>,
    defaultValues: initialData
      ? {
          key: initialData.key,
          description: initialData.description || '',
          enabled: initialData.enabled,
        }
      : {
          key: '',
          description: '',
          enabled: false,
        },
  });

  const onSubmit = async (values: FeatureFlagFormValues) => {
    setError(null);
    try {
      const isEditing = !!initialData;
      const payload = isEditing
        ? { description: values.description, enabled: values.enabled }
        : values;
      const res = await saveFeatureFlag(isEditing ? initialData.id : null, payload);
      if (res.error) {
        setError(res.error);
        return;
      }

      router.push('/admin/feature-flags');
      router.refresh();
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="space-y-6 bg-white p-6 shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl"
    >
      {error && <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">{error}</div>}

      <div className="grid grid-cols-1 gap-6">
        <div>
          <label className="block text-sm font-medium text-gray-700">Flag Key</label>
          <input
            {...form.register('key')}
            placeholder="e.g. TRUSS_3D_EXPORT"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-mono shadow-sm disabled:bg-gray-100"
            disabled={!!initialData}
          />
          {form.formState.errors.key && (
            <p className="mt-1 text-sm text-red-600">{form.formState.errors.key.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700">Description</label>
          <input
            {...form.register('description')}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            {...form.register('enabled')}
            className="h-4 w-4 rounded border-gray-300 text-blue-600"
          />
          <label className="text-sm font-medium text-gray-700">Enabled Globally</label>
        </div>
      </div>

      <div className="border-t pt-6 flex justify-end">
        <button
          type="submit"
          disabled={form.formState.isSubmitting}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
        >
          {form.formState.isSubmitting ? 'Saving...' : 'Save Feature Flag'}
        </button>
      </div>
    </form>
  );
}
