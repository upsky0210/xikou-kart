// M1 baseline: all values match the original formulas. No feel preset enabled.
export const SPEED_PRESENTATION = Object.freeze({
  referenceSpeed:11,
  outdoor:{fov:60,fovRange:15,boostFov:5,distance:5,distanceRange:-.9,height:2.6,heightRange:-.3},
  covered:{fov:68,fovRange:6,distance:3.7,height:2.5},
  lines:{startSpeed:5,speedRange:8,max:.65,boostMultiplier:1.25},
  engine:{basePitch:65,pitchPerSpeed:14,boostPitch:25},
  camera:{fovResponse:4,lookAhead:2,coveredLookAhead:1,lookHeight:1,targetHeight:1.05},
  streaks:{count:26,alpha:.55,width:1.7,centerX:.5,centerY:.56,angleStep:2.399963,phaseOffset:.618,
    baseRate:.0005,amountRate:.0006,radius:.76,travel:.36,length:.045,amountLength:.09,edgeEpsilon:.01,minAmount:.01,staleMs:700},
});
