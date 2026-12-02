import { Injectable } from '@nestjs/common';
import { TasteService } from '../taste/taste.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly taste: TasteService) {}

  getUserAnalytics(userId: string) {
    return this.taste.getTasteProfile(userId);
  }
}
