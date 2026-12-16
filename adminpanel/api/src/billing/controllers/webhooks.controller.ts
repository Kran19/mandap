import { Controller, Post, Headers, Req, BadRequestException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { WebhooksService } from '../services/webhooks.service.js';
import { Request } from 'express';
import * as crypto from 'crypto';

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

@Controller('billing/webhooks')
@SkipThrottle()
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('razorpay')
  async handleRazorpayWebhook(
    @Headers('x-razorpay-signature') signature: string,
    @Req() req: RequestWithRawBody
  ) {
    if (!signature) {
      throw new BadRequestException('Missing signature');
    }

    if (!req.rawBody) {
      throw new BadRequestException('Raw body not preserved');
    }

    // Try to parse the event id and type from the standard body, falling back to deterministic payload hash
    let providerEventId: string;
    let eventType: string;

    try {
      const payload = JSON.parse(req.rawBody.toString('utf8'));
      const headerEventId = req.headers['x-razorpay-event-id'];
      const fallbackDigest = crypto.createHash('sha256').update(req.rawBody).digest('hex');
      providerEventId =
        payload['x-razorpay-event-id'] ||
        payload['event_id'] ||
        (Array.isArray(headerEventId) ? headerEventId[0] : headerEventId) ||
        `hash_${fallbackDigest}`;
      eventType = payload['event'];
      if (!eventType) throw new Error();
    } catch {
      throw new BadRequestException('Invalid payload or missing event type');
    }

    await this.webhooksService.processWebhook(
      signature,
      req.rawBody,
      providerEventId as string,
      eventType
    );

    return { status: 'ok' };
  }
}
