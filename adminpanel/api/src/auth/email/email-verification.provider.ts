import { Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'crypto';

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  gatewayResponse?: any;
  statusSummary: string;
}

@Injectable()
export class EmailVerificationProvider {
  private readonly logger = new Logger(EmailVerificationProvider.name);

  async sendVerificationEmail(email: string, code: string, candidateName?: string): Promise<EmailSendResult> {
    const name = candidateName?.trim() || 'Candidate';
    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(`[EMAIL VERIFICATION] Sending verification code to: ${email} | Code: ${code}`);
    } else {
      this.logger.log(`[EMAIL VERIFICATION] Sending verification email to: ${email}`);
    }

    // If SMTP host is configured in environment, we could dispatch via SMTP.
    // By default, we provide a robust implementation that formats the message and dispatches/logs.
    const messageId = `email_${Date.now()}_${randomInt(100, 1000)}`;

    const resendApiKey = process.env.RESEND_API_KEY;
    const emailFrom = process.env.EMAIL_FROM || 'Mandap <no-reply@mandapbuilder.vardaansmartsolutions.com>';
    const subject = 'Your MANDAP Verification Code';

    if (resendApiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: emailFrom,
            to: [email],
            subject,
            text: `Hello ${name},\n\nYour verification code is: ${code}\n\nThis code expires in 5 minutes.`,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
        if (!res.ok) {
          throw new Error(data.message || `Email provider returned ${res.status}`);
        }
        const providerMsgId = data.id || messageId;
        this.logger.log(`[EMAIL DISPATCHED] To: ${email} | MsgID: ${providerMsgId}`);
        return {
          success: true,
          messageId: providerMsgId,
          gatewayResponse: { email, subject, recipientName: name },
          statusSummary: 'Verification email sent via provider',
        };
      } catch (err: any) {
        this.logger.error(`[EMAIL ERROR] Failed to send email to ${email}: ${err?.message || err}`);
        return {
          success: false,
          statusSummary: `Failed to send email: ${err?.message || err}`,
        };
      }
    }

    try {
      this.logger.log(`[EMAIL DISPATCHED (DEV/LOG FALLBACK)] To: ${email} | MsgID: ${messageId}`);

      return {
        success: true,
        messageId,
        gatewayResponse: { email, subject, recipientName: name },
        statusSummary: 'Verification email logged (no provider key configured)',
      };
    } catch (err: any) {
      this.logger.error(`[EMAIL ERROR] Failed to send email to ${email}: ${err?.message || err}`);
      return {
        success: false,
        statusSummary: `Failed to send email: ${err?.message || err}`,
      };
    }
  }
}
