import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { EmailVerificationDto, ForgotPasswordDto, LoginDto, ProviderSignInDto, ResetPasswordDto, SignUpDto, VerifyEmailCodeDto, VerifyPasswordResetCodeDto } from './dto/auth.dto.js';
import { JwtAuthGuard } from '../common/strategies/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorator/current.logged.user.js';
import { RateLimit } from '../common/security/rate-limit.js';
import { RateLimitGuard } from '../common/guard/rate-limit.guard.js';
import { ACCESS_COOKIE, REFRESH_COOKIE, readCookie } from '../common/security/cookies.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 5, identityLimit: 3, windowMs: 15 * 60_000 })
  signup(@Body() dto: SignUpDto) { return this.authService.signup(dto); }

  @Post('send-verification-code')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 10, identityLimit: 3, windowMs: 15 * 60_000 })
  sendVerificationCode(@Body() dto: EmailVerificationDto) { return this.authService.sendVerificationCode(dto); }

  @Post('resend-verification-code')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 10, identityLimit: 3, windowMs: 15 * 60_000 })
  resendVerificationCode(@Body() dto: EmailVerificationDto) { return this.authService.resendVerificationCode(dto); }

  @Post('verify-email')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 30, identityLimit: 10, windowMs: 10 * 60_000 })
  verifyEmail(@Body() dto: VerifyEmailCodeDto) { return this.authService.verifyEmailCode(dto); }

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 20, identityLimit: 8, windowMs: 15 * 60_000 })
  login(@Body() dto: LoginDto) { return this.authService.login(dto); }

  @Post('google')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 20, windowMs: 15 * 60_000 })
  googleSignIn(@Body() dto: ProviderSignInDto) { return this.authService.googleSignIn(dto); }

  @Post('apple')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 20, windowMs: 15 * 60_000 })
  appleSignIn(@Body() dto: ProviderSignInDto) { return this.authService.appleSignIn(dto); }

  @Post('forgot-password')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 10, identityLimit: 3, windowMs: 15 * 60_000 })
  forgotPassword(@Body() dto: ForgotPasswordDto) { return this.authService.forgotPassword(dto); }

  @Post('verify-reset-code')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 30, identityLimit: 5, windowMs: 10 * 60_000 })
  verifyResetCode(@Body() dto: VerifyPasswordResetCodeDto) { return this.authService.verifyPasswordResetCode(dto); }

  @Post('reset-password')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 10, windowMs: 15 * 60_000 })
  resetPassword(@Body() dto: ResetPasswordDto) { return this.authService.resetPassword(dto); }

  @Post('refresh')
  @UseGuards(RateLimitGuard)
  @RateLimit({ ipLimit: 60, windowMs: 60_000 })
  refresh(@Req() request: Request) {
    return this.authService.refresh(readCookie(request.headers.cookie, REFRESH_COOKIE));
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@CurrentUser() user: { sub: string }, @Res({ passthrough: true }) response: Response) {
    const secure = process.env.NODE_ENV === 'production';
    response.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure, sameSite: 'lax', path: '/' });
    response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: 'lax', path: '/' });
    return this.authService.logout(user.sub);
  }
}
