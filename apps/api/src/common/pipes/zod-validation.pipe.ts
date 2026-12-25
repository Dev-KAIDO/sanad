import { BadRequestException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const flattened = z.flattenError(result.error);
      const errors: Record<string, string[]> = {};

      for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
        if (Array.isArray(messages) && messages.length > 0) {
          errors[key] = messages.map(String);
        }
      }
      if (flattened.formErrors.length > 0) {
        errors['_form'] = flattened.formErrors;
      }

      throw new BadRequestException({
        message: 'بيانات الطلب غير صالحة',
        errors,
      });
    }
    return result.data;
  }
}
