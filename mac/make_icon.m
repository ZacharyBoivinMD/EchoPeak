// Draws the Echo Peak app icon (ultrasound fan + mountain) into an .iconset folder.
// Built and run by build.sh:  make_icon <output.iconset>
#import <Cocoa/Cocoa.h>

static uint64_t seed = 42;
static CGFloat rnd(void) { seed = seed * 6364136223846793005ULL + 1442695040888963407ULL; return (CGFloat)(seed >> 33) / (CGFloat)(1ULL << 31); }

static NSBezierPath *ridgePath(CGFloat s, BOOL closed) {
    NSBezierPath *p = [NSBezierPath bezierPath];
    CGFloat pts[][2] = {{.12,.12},{.36,.44},{.44,.38},{.56,.64},{.70,.36},{.88,.12}};
    [p moveToPoint:NSMakePoint(s * pts[0][0], s * pts[0][1])];
    for (int i = 1; i < 6; i++) [p lineToPoint:NSMakePoint(s * pts[i][0], s * pts[i][1])];
    if (closed) [p closePath];
    return p;
}

static NSData *draw(int px) {
    CGFloat s = px;
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:px pixelsHigh:px
        bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    seed = 42;

    CGFloat inset = s * 0.09;
    NSBezierPath *bg = [NSBezierPath bezierPathWithRoundedRect:NSMakeRect(inset, inset, s - 2 * inset, s - 2 * inset)
                                                       xRadius:s * 0.19 yRadius:s * 0.19];
    [[NSColor colorWithRed:0.05 green:0.07 blue:0.09 alpha:1] setFill]; [bg fill];
    [bg addClip];

    // ultrasound sector, apex at top
    NSPoint apex = NSMakePoint(s / 2, s * 0.86);
    NSBezierPath *fan = [NSBezierPath bezierPath];
    [fan moveToPoint:apex];
    [fan appendBezierPathWithArcWithCenter:apex radius:s * 0.72 startAngle:270 - 38 endAngle:270 + 38];
    [fan closePath];
    [[NSColor colorWithWhite:0.10 alpha:1] setFill]; [fan fill];

    [NSGraphicsContext saveGraphicsState];
    [fan addClip];
    CGFloat d = MAX(1, s / 256);
    for (int i = 0; i < (int)(s * 6); i++) {
        CGFloat x = rnd() * s, y = rnd() * s;
        [[NSColor colorWithWhite:0.5 + rnd() * 0.5 alpha:0.10 + rnd() * 0.15] setFill];
        [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x, y, d, d)] fill];
    }
    NSGradient *g = [[NSGradient alloc] initWithStartingColor:[NSColor colorWithWhite:0.75 alpha:1]
                                                  endingColor:[NSColor colorWithWhite:0.22 alpha:1]];
    [g drawInBezierPath:ridgePath(s, YES) angle:-90];
    NSBezierPath *ridge = ridgePath(s, NO);
    ridge.lineWidth = s * 0.025; ridge.lineJoinStyle = NSLineJoinStyleRound;
    [NSColor.whiteColor setStroke]; [ridge stroke];
    [NSGraphicsContext restoreGraphicsState];

    // teal trail + climber
    NSColor *teal = [NSColor colorWithRed:0.31 green:0.82 blue:0.77 alpha:1];
    NSBezierPath *trail = [NSBezierPath bezierPath];
    [trail moveToPoint:NSMakePoint(s * .30, s * .16)];
    [trail lineToPoint:NSMakePoint(s * .62, s * .26)];
    [trail lineToPoint:NSMakePoint(s * .45, s * .40)];
    trail.lineWidth = s * 0.03; trail.lineCapStyle = NSLineCapStyleRound; trail.lineJoinStyle = NSLineJoinStyleRound;
    [teal setStroke]; [trail stroke];
    [teal setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(s * .41, s * .36, s * .08, s * .08)] fill];

    // summit flag
    NSBezierPath *pole = [NSBezierPath bezierPath];
    [pole moveToPoint:NSMakePoint(s * .56, s * .64)]; [pole lineToPoint:NSMakePoint(s * .56, s * .76)];
    pole.lineWidth = s * 0.014; [NSColor.whiteColor setStroke]; [pole stroke];
    NSBezierPath *flag = [NSBezierPath bezierPath];
    [flag moveToPoint:NSMakePoint(s * .56, s * .76)];
    [flag lineToPoint:NSMakePoint(s * .65, s * .735)];
    [flag lineToPoint:NSMakePoint(s * .56, s * .71)];
    [flag closePath];
    [[NSColor colorWithRed:1 green:0.36 blue:0.45 alpha:1] setFill]; [flag fill];

    [NSGraphicsContext restoreGraphicsState];
    return [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSString *out = argc > 1 ? @(argv[1]) : @"EchoPeak.iconset";
        [NSFileManager.defaultManager createDirectoryAtPath:out withIntermediateDirectories:YES attributes:nil error:nil];
        int sizes[] = {16, 32, 128, 256, 512};
        for (int i = 0; i < 5; i++) {
            int b = sizes[i];
            [draw(b) writeToFile:[out stringByAppendingFormat:@"/icon_%dx%d.png", b, b] atomically:YES];
            [draw(b * 2) writeToFile:[out stringByAppendingFormat:@"/icon_%dx%d@2x.png", b, b] atomically:YES];
        }
    }
    return 0;
}
