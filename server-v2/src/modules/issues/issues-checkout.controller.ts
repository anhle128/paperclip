import {
  Body,
  Controller,
  Inject,
  Param,
  Post,
  UsePipes,
} from '@nestjs/common';

import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesCheckoutService } from './issues-checkout.service.js';
import { checkoutIssueSchema, type CheckoutIssueDto } from './dto/checkout-issue.dto.js';

@Controller()
export class IssuesCheckoutController {
  constructor(@Inject(IssuesCheckoutService) private readonly checkoutService: IssuesCheckoutService) {}

  @Post('issues/:id/checkout')
  @UsePipes(new ZodValidationPipe(checkoutIssueSchema))
  checkout(
    @Param('id') id: string,
    @Body() dto: CheckoutIssueDto,
    @CurrentActor() actor: Actor,
  ) {
    return this.checkoutService.checkout(id, dto, actor);
  }

  @Post('issues/:id/release')
  release(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.checkoutService.release(id, actor);
  }
}
